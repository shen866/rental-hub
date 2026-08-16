import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, LessThanOrEqual, Not } from 'typeorm';
import { addMoney, mulMoney } from '../../../common/utils/money.util';
import {
  Checkout,
  CheckoutStatus,
} from '../../checkouts/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { PaymentsService } from '../../bills/services/payments.service';
import { MetersService } from '../../apartments/meters.service';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';
import { LeaseFee, FeeType } from '../entities/lease-fee.entity';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { SettleDepositService } from './settle-deposit.service';

dayjs.extend(utc);

const CYCLE_MONTHS: Record<RentCycle, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};

/** 尾期账单入参：在事务内创建（尾期租金按天折算 + 尾期水电按读数实算 + 损坏扣款） */
type TailBillInput = {
  lease: Lease & { fees?: LeaseFee[] };
  periodStart: Date;
  terminateDate: Date;
  damageDeduction: number;
  finalWaterReading?: number;
  finalPowerReading?: number;
};

/**
 * 退租编排（lease.terminate，§5.3）：
 * 验收 → 终表 → 尾期账单 → 押金清算 → 尾账改标 → 释放房间 + 租约 TERMINATED。
 * 跨外部退款不适用单一 DB 事务，本实现把退款以外步骤放在一个事务内完成；
 * 退款流水与尾账改标由 SettleDepositService 在同一事务内承担（当前无外部退款通道，Saga 留待接入真实退款）。
 */
@Injectable()
export class TerminateLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly metersService: MetersService,
    private readonly settleDepositService: SettleDepositService,
  ) {}

  async execute(
    organizationId: string,
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ) {
    const lease = await this.dataSource.getRepository(Lease).findOne({
      where: { id: leaseId, organizationId },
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

    return this.dataSource.transaction(async (manager) => {
      // 1. 验收单 PENDING → INSPECTED
      const checkout = await manager.getRepository(Checkout).save(
        manager.getRepository(Checkout).create({
          organizationId,
          leaseId,
          status: CheckoutStatus.PENDING,
          inspectionNote: dto.inspectionNote ?? null,
          damageDeduction: dto.damageDeduction ?? 0,
        }),
      );
      await manager.getRepository(Checkout).update(checkout.id, {
        status: CheckoutStatus.INSPECTED,
      });

      // 2. 尾期账单（补最后账期：租金按天折算、水电按终表实算、损坏扣款）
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

      // 3. 押金清算（抵扣 → 退款 → 尾账改标）
      const settleResult = await this.settleDepositService.settle(
        organizationId,
        leaseId,
        { operatorId, refundMethod: dto.refundMethod },
        manager,
      );

      // 4. 清算单快照（清算时刻只读，不回写）
      const utilityAmount = addMoney(
        ...(tailBill.items ?? [])
          .filter((item) => item.category === BillCategory.UTILITY)
          .map((item) => item.amount),
      );
      const settlement = await manager.getRepository(Settlement).save(
        manager.getRepository(Settlement).create({
          organizationId,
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

      // 5. 验收单 SETTLED + 释放房间 + 租约 TERMINATED
      await manager.getRepository(Checkout).update(checkout.id, {
        status: CheckoutStatus.SETTLED,
      });
      await manager.getRepository(Room).update(lease.roomId, {
        status: RoomStatus.VACANT,
      });
      await manager.getRepository(Lease).update(lease.id, {
        status: LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
      });

      return {
        leaseId,
        checkoutId: checkout.id,
        settlementId: settlement.id,
        tailBillId: tailBill.id,
        ...settleResult,
        settlementBillIds: settleResult.settlementBillIds,
      };
    });
  }

  /** 尾期账单起点：最近一张非作废账单的出账日（无则起租日），与终止日取较晚者 */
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

  /** 在事务内创建尾期账单（尾期租金按天折算，水电按终表读数实算，损坏扣款落 OTHER 条目） */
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
    const occupiedDays = terminateDay.diff(periodStartDay, 'day') + 1; // 含起止当天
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

    // 终表读数 → 尾期水电（上次读数在 periodStart 之前/之时）
    if (input.finalWaterReading !== undefined) {
      const amount = await this.utilityAmount(
        lease,
        MeterType.WATER,
        periodStart,
        input.finalWaterReading,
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
        organizationId: lease.organizationId,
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
    return { ...bill, items: savedItems };
  }

  /** 计算尾期水电：最近一次读数在 periodStart 前/时，与终表读数之差 × 倍率 × 单价 */
  private async utilityAmount(
    lease: Lease,
    type: MeterType,
    periodStart: Date,
    finalValue: number,
    manager: EntityManager,
  ): Promise<number> {
    const meter = await this.metersService.findOrCreateRoomMeter(
      lease.organizationId,
      lease.roomId,
      type,
      manager,
    );
    const previous = await manager.getRepository(MeterReading).findOne({
      where: { meterId: meter.id, readingDate: LessThanOrEqual(periodStart) },
      order: { readingDate: 'DESC' },
    });
    // 终表读数落库（归属本租约）
    await manager.getRepository(MeterReading).save(
      manager.getRepository(MeterReading).create({
        organizationId: lease.organizationId,
        meterId: meter.id,
        leaseId: lease.id,
        readingDate: dayjs.utc().startOf('day').toDate(),
        value: finalValue,
      }),
    );
    const previousValue = previous?.value ?? 0;
    const usage =
      Math.max(0, finalValue - previousValue) * Number(meter.multiplier ?? 1);
    const unitPrice =
      type === MeterType.WATER ? lease.waterUnitPrice : lease.powerUnitPrice;
    return mulMoney(usage, unitPrice);
  }
}
