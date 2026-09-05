import { billingValue, utilityAmount } from '../bills/utils/meter-usage';
import { saveMeterReading } from '../bills/utils/save-meter-reading';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, In, LessThanOrEqual, Not } from 'typeorm';
import { paginate } from '../../common/utils/paginate';
import { addMoney, mulMoney } from '../../common/utils/money.util';
import { MetersService } from '../apartments/meters.service';
import { MeterType } from '../apartments/entities/meter.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { ApartmentsService } from '../apartments/apartments.service';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Bill, BillStatus } from '../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../bills/entities/bill-item.entity';
import { PaymentsService } from '../bills/services/payments.service';
import { AggregateType, DomainEventType } from '../events/domain-event';
import { OutboxPublisher } from '../events/outbox-publisher.service';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../leases/entities/lease.entity';
import { LeaseFee, FeeType } from '../leases/entities/lease-fee.entity';
import {
  TerminateLeaseDto,
  UnfinishedBillHandling,
} from '../leases/dto/terminate-lease.dto';
import { SettleDepositService } from '../leases/services/settle-deposit.service';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import { Checkout, CheckoutStatus } from './entities/checkout.entity';
import { Settlement, SettlementStatus } from './entities/settlement.entity';

dayjs.extend(utc);

type TailBillInput = {
  lease: Lease & { fees?: LeaseFee[] };
  periodStart: Date;
  terminateDate: Date;
  damageDeduction: number;
  finalWaterReading?: number;
  finalPowerReading?: number;
};

/**
 * 退房结算服务（B-7/B-8）：验收 → 尾期水电 → 定损（单一金额）→ 结算单快照。
 * 租客侧退租结算逻辑自 TerminateLeaseService 抽取复用；
 * 支持验收单查询与结算作废/重算（状态回退 + 留痕）。
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly metersService: MetersService,
    private readonly settleDepositService: SettleDepositService,
    private readonly apartmentsService: ApartmentsService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 验收单列表（可按状态筛选，双侧共用） */
  async list(status?: CheckoutStatus, page?: number, pageSize?: number) {
    return paginate(
      this.dataSource.getRepository(Checkout),
      {
        where: { ...(status ? { status } : {}) },
        relations: {
          lease: { room: true, tenant: true },
          masterLease: { apartment: true, landlord: true },
        },
        order: { createdAt: 'DESC' },
      },
      page,
      pageSize,
    );
  }

  /** 验收单详情（含结算单快照与双侧关联） */
  async getById(id: string) {
    const checkout = await this.dataSource.getRepository(Checkout).findOne({
      where: { id },
      relations: {
        lease: { room: { apartment: true }, tenant: true },
        masterLease: { apartment: true, landlord: true },
      },
    });
    if (!checkout) throw new NotFoundException('验收单不存在');
    const settlement = await this.dataSource.getRepository(Settlement).findOne({
      where: { checkoutId: id },
      order: { createdAt: 'DESC' },
    });
    return { ...checkout, settlement: settlement ?? null };
  }

  /**
   * 租客侧退租完整结算（lease.terminate 编排，自 TerminateLeaseService 抽取）：
   * 验收单 PENDING→INSPECTED → 尾期账单（按天折算 + 水电实算 + 损坏扣款）→
   * 押金清算 → 结算单快照 SETTLED → 验收单 SETTLED、房间 VACANT、租约 TERMINATED。
   * 返回 isEarly（提前退租判定，B-6）供前端提示。
   */
  async terminateLease(
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ) {
    const lease = await this.dataSource.getRepository(Lease).findOne({
      where: { id: leaseId },
      relations: { fees: true, room: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (
      lease.status !== LeaseStatus.ACTIVE &&
      lease.status !== LeaseStatus.EXPIRED
    ) {
      throw new BadRequestException('仅生效租约可以退租');
    }

    const terminateDate = dto.terminateDate
      ? dayjs.utc(dto.terminateDate).startOf('day').toDate()
      : dayjs.utc().startOf('day').toDate();
    // 提前退租判定（B-6 / F-20）：退租日早于租约结束日。
    // 自动续租的不定期租约（F-21）无固定结束日，任何时点退租都不构成违约，恒为 false。
    const isEarly =
      lease.endDate !== null &&
      dayjs
        .utc(terminateDate)
        .isBefore(dayjs.utc(lease.endDate).startOf('day'), 'day');

    return this.dataSource.transaction(async (manager) => {
      const checkout = await manager.getRepository(Checkout).save(
        manager.getRepository(Checkout).create({
          leaseId,
          status: CheckoutStatus.PENDING,
          inspectionNote: dto.inspectionNote ?? null,
          damageDeduction: dto.damageDeduction ?? 0,
          terminateDate,
          finalWaterReading: dto.finalWaterReading ?? null,
          finalPowerReading: dto.finalPowerReading ?? null,
        }),
      );
      await manager.getRepository(Checkout).update(checkout.id, {
        status: CheckoutStatus.INSPECTED,
      });

      const periodStart = await this.resolveTailPeriodStart(
        lease,
        terminateDate,
        manager,
      );
      if (dayjs(terminateDate).isBefore(periodStart, 'day')) {
        throw new BadRequestException('退租日早于最近出账日');
      }
      const tailBill = await this.createTailBill(
        {
          lease,
          periodStart,
          terminateDate,
          damageDeduction: dto.damageDeduction ?? 0,
          finalWaterReading: dto.finalWaterReading,
          finalPowerReading: dto.finalPowerReading,
        },
        manager,
      );

      const settleResult = await this.settleDepositService.settle(
        leaseId,
        { operatorId, refundMethod: dto.refundMethod },
        manager,
      );

      // 未完成账单统一处理（缺省 UNIFIED）：逐个结算校验已结清 / 统一结算批量核销（同事务）
      const unfinishedBillHandling =
        dto.unfinishedBillHandling ?? UnfinishedBillHandling.UNIFIED;
      await this.handleUnfinishedBills(
        leaseId,
        unfinishedBillHandling,
        manager,
      );

      const utilityAmount = addMoney(
        ...(tailBill.items ?? [])
          .filter((item) => item.category === BillCategory.UTILITY)
          .map((item) => item.amount),
      );
      const settlement = await manager.getRepository(Settlement).save(
        manager.getRepository(Settlement).create({
          checkoutId: checkout.id,
          leaseId,
          unpaidAmount: settleResult.unpaidBeforeAmount,
          utilityAmount,
          damageAmount: dto.damageDeduction ?? 0,
          depositAppliedAmount: settleResult.deductedAmount,
          depositReturnedAmount: settleResult.refundedAmount,
          outstandingAmount: settleResult.outstandingAmount,
          status: SettlementStatus.SETTLED,
        }),
      );

      await manager.getRepository(Checkout).update(checkout.id, {
        status: CheckoutStatus.SETTLED,
        tailBillId: tailBill.id,
      });
      await manager.getRepository(Room).update(lease.roomId, {
        status: RoomStatus.VACANT,
      });
      await manager.getRepository(Lease).update(lease.id, {
        status: LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
      });
      await this.outbox.record(
        {
          eventType: DomainEventType.CheckoutSettled,
          aggregateType: AggregateType.Checkout,
          aggregateId: checkout.id,
          payload: { checkoutId: checkout.id, leaseId },
        },
        manager,
      );

      return {
        leaseId,
        checkoutId: checkout.id,
        settlementId: settlement.id,
        tailBillId: tailBill.id,
        isEarly,
        unfinishedBillHandling,
        ...settleResult,
        settlementBillIds: settleResult.settlementBillIds,
      };
    });
  }

  /**
   * 结算时未完成账单（UNPAID/PENDING）的统一处理（同事务，settle 之后调用）：
   * - UNIFIED（统一结算）：将租约下所有未完成账单核销 WRITTEN_OFF 并备注「退租统一结算」——
   *   应收事实保留在账单与结算单快照（unpaidAmount/outstandingAmount），不再计入未收；
   * - INDIVIDUAL（逐个结算）：校验租约下无未完成账单（用户已逐笔收款结清），否则 400 提示。
   * 已 PAID / VOID / WRITTEN_OFF 账单不受影响；已发生的收款与押金抵扣流水保留留痕。
   */
  private async handleUnfinishedBills(
    leaseId: string,
    handling: UnfinishedBillHandling,
    manager: EntityManager,
  ): Promise<void> {
    const unfinished = await manager.getRepository(Bill).find({
      where: {
        leaseId,
        status: Not(
          In([BillStatus.VOID, BillStatus.PAID, BillStatus.WRITTEN_OFF]),
        ),
      },
    });
    if (unfinished.length === 0) return;

    if (handling === UnfinishedBillHandling.INDIVIDUAL) {
      throw new BadRequestException(
        `存在 ${unfinished.length} 笔未完成账单，请先逐个结算，或改用统一结算`,
      );
    }
    await manager.getRepository(Bill).update(
      { id: In(unfinished.map((bill) => bill.id)) },
      {
        status: BillStatus.WRITTEN_OFF,
        note: '退租统一结算',
      },
    );
  }

  /**
   * 作废结算（B-8 / F-19）：结算单置 VOID（留痕）→ 验收单置 VOID →
   * 租约/合同回退至结算前状态、房间回退非 VACANT → 允许重新结算生成新结算单。
   * 口径：仅回退状态机；已发生的收款与押金清算流水保留留痕，重新结算按剩余可用额计算。
   */
  async void(id: string, reason: string) {
    const checkout = await this.dataSource.getRepository(Checkout).findOne({
      where: { id },
    });
    if (!checkout) throw new NotFoundException('验收单不存在');
    if (checkout.status !== CheckoutStatus.SETTLED) {
      throw new BadRequestException('仅已结算的验收单可以作废');
    }

    await this.dataSource.transaction(async (manager) => {
      const settlementRepo = manager.getRepository(Settlement);
      const settlement = await settlementRepo.findOne({
        where: { checkoutId: id },
        order: { createdAt: 'DESC' },
      });
      if (settlement && settlement.status !== SettlementStatus.VOID) {
        await settlementRepo.update(settlement.id, {
          status: SettlementStatus.VOID,
          voidedAt: new Date(),
          voidReason: reason,
        });
      }
      await manager.getRepository(Checkout).update(id, {
        status: CheckoutStatus.VOID,
      });

      if (checkout.leaseId) {
        await this.revertLeaseTermination(checkout, manager);
      } else if (checkout.masterLeaseId) {
        await this.revertMasterLeaseTermination(checkout, manager);
      }
    });

    return this.getById(id);
  }

  /** 租客侧回退：尾期账单作废、租约回退生效、房间回退占用 */
  private async revertLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    // 尾期账单强制作废（条目清零、总额清零；已发生的收款/押金抵扣流水保留留痕）
    if (checkout.tailBillId) {
      await manager
        .getRepository(BillItem)
        .update({ billId: checkout.tailBillId }, { amount: 0 });
      await manager.getRepository(Bill).update(checkout.tailBillId, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
    }

    const lease = await manager.getRepository(Lease).findOne({
      where: { id: checkout.leaseId! },
    });
    if (!lease || lease.status !== LeaseStatus.TERMINATED) return;
    // 不定期租约（无结束日）回退为 ACTIVE；固定期限按结束日是否已过判定
    const restored =
      lease.endDate !== null &&
      dayjs.utc(lease.endDate).isBefore(dayjs.utc().startOf('day'), 'day')
        ? LeaseStatus.EXPIRED
        : LeaseStatus.ACTIVE;
    await manager.getRepository(Lease).update(lease.id, {
      status: restored,
      terminatedAt: null,
    });
    await manager
      .getRepository(Room)
      .update(
        { id: lease.roomId, status: RoomStatus.VACANT },
        { status: RoomStatus.OCCUPIED },
      );
  }

  /** 房东侧回退：合同回退生效、恢复当前合同指针、房间回退占用 */
  private async revertMasterLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    const masterLease = await manager
      .getRepository(MasterLease)
      .findOne({ where: { id: checkout.masterLeaseId! } });
    if (!masterLease || masterLease.status !== MasterLeaseStatus.TERMINATED)
      return;
    const restored = dayjs
      .utc(masterLease.endDate)
      .isBefore(dayjs.utc().startOf('day'), 'day')
      ? MasterLeaseStatus.EXPIRED
      : MasterLeaseStatus.ACTIVE;
    await manager.getRepository(MasterLease).update(masterLease.id, {
      status: restored,
      terminatedAt: null,
    });
    await this.apartmentsService.setCurrentMasterLease(
      masterLease.apartmentId,
      masterLease.id,
      manager,
    );
    // 房态防御性回退（仅仍为 VACANT 的房间；避免误伤已入住/维护中房间）
    await manager
      .getRepository(Room)
      .update(
        { apartmentId: masterLease.apartmentId, status: RoomStatus.VACANT },
        { status: RoomStatus.OCCUPIED },
      );
  }

  private async resolveTailPeriodStart(
    lease: Lease,
    terminateDate: Date,
    manager: EntityManager,
  ): Promise<Date> {
    const lastBill = await manager.getRepository(Bill).findOne({
      where: { leaseId: lease.id, status: Not(BillStatus.VOID) },
      order: { billingDate: 'DESC' },
    });
    const leaseStart = dayjs.utc(lease.startDate).startOf('day');
    const candidates = [leaseStart.toDate()];
    if (lastBill) candidates.push(dayjs.utc(lastBill.billingDate).toDate());
    const latest = new Date(
      Math.max(...candidates.map((date) => date.getTime())),
    );
    return latest;
  }

  private async createTailBill(
    input: TailBillInput,
    manager: EntityManager,
  ): Promise<
    Bill & { items?: Array<{ category: BillCategory; amount: number }> }
  > {
    const { lease, periodStart, terminateDate } = input;
    const periodStartDay = dayjs.utc(periodStart).startOf('day');
    const terminateDay = dayjs.utc(terminateDate).startOf('day');
    const cycleMonths = CYCLE_MONTHS[lease.rentCycle];
    const cycleEnd = periodStartDay.add(cycleMonths, 'month');
    const cycleDays = cycleEnd.diff(periodStartDay, 'day');
    const occupiedDays = terminateDay.diff(periodStartDay, 'day') + 1;
    const ratio = cycleDays > 0 ? occupiedDays / cycleDays : 0;

    const items: Array<{
      category: BillCategory;
      name: string;
      amount: number;
      periodStart: Date;
      periodEnd: Date;
    }> = [
      {
        category: BillCategory.RENT,
        name: '房租（尾期按天折算）',
        amount: mulMoney(lease.rentAmount, ratio),
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      },
    ];
    for (const fee of lease.fees ?? []) {
      items.push({
        category:
          fee.type === FeeType.OTHER ? BillCategory.OTHER : BillCategory.FEE,
        name: fee.name,
        amount: mulMoney(fee.amount, ratio),
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }

    if (input.finalWaterReading !== undefined) {
      const amount = await this.utilityAmount(
        lease,
        MeterType.WATER,
        periodStart,
        input.finalWaterReading,
        terminateDate,
        manager,
      );
      items.push({
        category: BillCategory.UTILITY,
        name: '水费（尾期实算）',
        amount,
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }
    if (input.finalPowerReading !== undefined) {
      const amount = await this.utilityAmount(
        lease,
        MeterType.POWER,
        periodStart,
        input.finalPowerReading,
        terminateDate,
        manager,
      );
      items.push({
        category: BillCategory.UTILITY,
        name: '电费（尾期实算）',
        amount,
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }

    if (input.damageDeduction > 0) {
      items.push({
        category: BillCategory.OTHER,
        name: '损坏扣款',
        amount: input.damageDeduction,
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }

    const bill = await manager.getRepository(Bill).save(
      manager.getRepository(Bill).create({
        leaseId: lease.id,
        billingDate: periodStartDay.toDate(),
        dueDate: terminateDay.toDate(),
        status: BillStatus.UNPAID,
      }),
    );
    const savedItems = await manager.getRepository(BillItem).save(
      items.map((item) =>
        manager.getRepository(BillItem).create({
          ...item,
          billId: bill.id,
        }),
      ),
    );
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: bill.id,
        payload: { billId: bill.id, leaseId: lease.id },
      },
      manager,
    );
    return { ...bill, items: savedItems };
  }

  /** 使用退租日终表读数与累计衔接量结算尾期水电。 */
  private async utilityAmount(
    lease: Lease,
    type: MeterType,
    periodStart: Date,
    finalValue: number,
    terminateDate: Date,
    manager: EntityManager,
  ): Promise<number> {
    const meter = await this.metersService.findOrCreateRoomMeter(
      lease.roomId,
      type,
      manager,
    );
    const previous = await manager.getRepository(MeterReading).findOne({
      where: { meterId: meter.id, readingDate: LessThanOrEqual(periodStart) },
      order: { readingDate: 'DESC' },
    });
    const current = await saveMeterReading(manager, {
      meterId: meter.id,
      leaseId: lease.id,
      readingDate: dayjs.utc(terminateDate).startOf('day').toDate(),
      value: finalValue,
    });
    const previousValue = previous
      ? billingValue(previous)
      : meter.initialValue;
    const unitPrice =
      type === MeterType.WATER ? lease.waterUnitPrice : lease.powerUnitPrice;
    return utilityAmount(previousValue, billingValue(current), unitPrice);
  }
}
