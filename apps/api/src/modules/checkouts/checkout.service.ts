import { RentSettlementService } from './services/rent-settlement.service';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { paginate } from '../../common/utils/paginate';
import { addMoney, subMoney } from '../../common/utils/money.util';
import { startOfDay } from '../../common/utils/date.util';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { ApartmentsService } from '../apartments';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../bills/entities/bill-item.entity';
import { PaymentMethod } from '../bills/entities/payment-method.enum';
import {
  PaymentsService,
  allocateDepositShares,
  billDisplayNameOf,
} from '../bills';
import { AggregateType, DomainEventType } from '../events/domain-event';
import { OutboxPublisher } from '../events/outbox-publisher.service';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../leases/entities/deposit.entity';
import {
  DepositTransaction,
  DepositTransactionType,
} from '../leases/entities/deposit-transaction.entity';
import { Lease, LeaseStatus } from '../leases/entities/lease.entity';
import { DepositService } from '../leases';
import { TerminateLeaseDto } from './dto/terminate-lease.dto';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';
import { Checkout, CheckoutStatus } from './entities/checkout.entity';
import { Settlement, SettlementStatus } from './entities/settlement.entity';
import { TerminationReason } from './termination-reason.enum';

type SettlementItemsResult = Awaited<
  ReturnType<RentSettlementService['buildSettlementItems']>
>;

type TerminationContext = {
  lease: Lease;
  terminateDate: Date;
  isEarly: boolean;
  checkout: Checkout;
};

type PenaltyAmounts = {
  tenantPenaltyAmount: number;
  landlordCompensationAmount: number;
};

type CollectedSettlement = {
  rentResult: SettlementItemsResult;
  depositResult: { items: Array<Partial<BillItem>>; refundedAmount: number };
  settlementBill: Bill | null;
  settlementNetAmount: number;
  unpaidPeriodicAmount: number;
};

/**
 * 退房结算服务（B-7/B-8）：验收 → 退租轧差结算账单 → 押金全额退付 → 结算单快照。
 * 结算口径：原周期账单完全不动（退租后按原额走正常收款）；
 * 租金多退少补、尾期水电、定损、违约金、赔偿与应退押金全部在一张结算账单中轧差，
 * 净额为正=租客补收、为负=退付租客。
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly depositService: DepositService,
    private readonly apartmentsService: ApartmentsService,
    private readonly outbox: OutboxPublisher,
    private readonly rentSettlement: RentSettlementService,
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
   * 租客侧退租完整结算（lease.terminate 编排）：
   * 验收单 INSPECTED → 租金折算与尾期水电条目 → 押金全额退付条目 →
   * 定损/违约金/赔偿条目 → 轧差结算账单 → 结算单快照 SETTLED →
   * 验收单 SETTLED、房间 VACANT、租约 TERMINATED。
   */
  async terminateLease(
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const context = await this.loadTerminationContext(leaseId, dto, manager);
      return this.processLeaseTermination(context, dto, operatorId, manager);
    });
  }

  /** 锁定并校验租约、解析退租日与提前退租标记、创建验收单并推进至已验收 */
  private async loadTerminationContext(
    leaseId: string,
    dto: TerminateLeaseDto,
    manager: EntityManager,
  ): Promise<TerminationContext> {
    const lockedLease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lockedLease) throw new NotFoundException('租约不存在');
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      relations: { room: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (
      lease.importHandover &&
      (lease.importHandover.managementStatus !== 'MANAGED' ||
        !lease.importHandover.rentFrom ||
        !lease.importHandover.depositKnown ||
        !lease.importHandover.keyDepositKnown ||
        !lease.importHandover.waterBillingMode ||
        (lease.importHandover.waterBillingMode === 'METERED' &&
          !lease.importHandover.waterReadingId) ||
        !lease.importHandover.powerBillingMode ||
        (lease.importHandover.powerBillingMode === 'METERED' &&
          !lease.importHandover.powerReadingId))
    )
      throw new BadRequestException(
        '历史租约尚未完成收费与押金接续确认，请先核对迁入事项再退租结算',
      );
    if (
      lease.status !== LeaseStatus.ACTIVE &&
      lease.status !== LeaseStatus.EXPIRED
    ) {
      throw new BadRequestException('仅生效租约可以退租');
    }

    const terminateDate = dto.terminateDate
      ? startOfDay(dto.terminateDate).toDate()
      : startOfDay(new Date()).toDate();
    const isEarly =
      lease.endDate !== null &&
      startOfDay(terminateDate).isBefore(startOfDay(lease.endDate), 'day');
    if (isEarly && !dto.terminationReason) {
      throw new BadRequestException('提前退租请选择退租发起方式');
    }

    const checkout = await manager.getRepository(Checkout).save(
      manager.getRepository(Checkout).create({
        leaseId,
        status: CheckoutStatus.INSPECTED,
        inspectionNote: dto.inspectionNote ?? null,
        damageDeduction: dto.damageDeduction ?? 0,
        terminateDate,
        finalWaterReading: dto.finalWaterReading ?? null,
        finalPowerReading: dto.finalPowerReading ?? null,
      }),
    );
    return { lease, terminateDate, isEarly, checkout };
  }

  /** 编排退租结算：汇总结算条目 → 生成结算账单 → 保存结算快照 → 推进状态机 */
  private async processLeaseTermination(
    context: TerminationContext,
    dto: TerminateLeaseDto,
    operatorId: string,
    manager: EntityManager,
  ) {
    const amounts = resolvePenaltyAmounts(context, dto);
    const collected = await this.collectSettlement(
      context,
      dto,
      operatorId,
      amounts,
      manager,
    );
    const settlement = await this.saveSettlementSnapshot(
      { context, dto, amounts, collected },
      manager,
    );
    await this.finalizeTermination(
      context.lease,
      context.checkout,
      collected.settlementBill,
      manager,
    );
    return buildTerminationResult({
      context,
      dto,
      amounts,
      collected,
      settlement,
    });
  }

  /** 汇总租金/尾期水电/押金退付/定损违约金条目，生成轧差结算账单并回传金额口径 */
  private async collectSettlement(
    context: TerminationContext,
    dto: TerminateLeaseDto,
    operatorId: string,
    amounts: PenaltyAmounts,
    manager: EntityManager,
  ): Promise<CollectedSettlement> {
    const { lease, terminateDate, checkout } = context;
    const rentResult = await this.rentSettlement.buildSettlementItems(
      lease,
      dto,
      terminateDate,
      checkout.id,
      manager,
    );
    const depositResult = await this.settleDeposits(
      lease,
      dto.refundMethod,
      checkout.id,
      operatorId,
      terminateDate,
      manager,
    );
    const items = [
      ...rentResult.rentItems,
      ...rentResult.utilityItems,
      ...depositResult.items,
      ...buildLiabilityItems({
        terminateDate,
        damageDeduction: dto.damageDeduction ?? 0,
        ...amounts,
      }),
    ];
    const settlementBill = await this.createSettlementBill(
      lease,
      terminateDate,
      items,
      manager,
    );
    return {
      rentResult,
      depositResult,
      settlementBill,
      settlementNetAmount: addMoney(...items.map((item) => item.amount ?? 0)),
      unpaidPeriodicAmount: await this.sumUnpaidPeriodic(lease.id, manager),
    };
  }

  /** 保存结算单快照（SETTLED），记录轧差口径的全部金额字段 */
  private async saveSettlementSnapshot(
    input: {
      context: TerminationContext;
      dto: TerminateLeaseDto;
      amounts: PenaltyAmounts;
      collected: CollectedSettlement;
    },
    manager: EntityManager,
  ) {
    const { context, dto, amounts, collected } = input;
    const { rentResult } = collected;
    return manager.getRepository(Settlement).save(
      manager.getRepository(Settlement).create({
        checkoutId: context.checkout.id,
        leaseId: context.lease.id,
        terminationReason: dto.terminationReason ?? null,
        isEarly: context.isEarly,
        tenantPenaltyAmount: amounts.tenantPenaltyAmount,
        landlordCompensationAmount: amounts.landlordCompensationAmount,
        rentSettlementMode: rentResult.rentSettlementMode,
        dailyRent: rentResult.dailyRent,
        dailyRentStartDate: rentResult.dailyRentStartDate,
        dailyRentDays: rentResult.dailyRentDays,
        rentAdjustmentAmount: rentResult.rentAdjustmentAmount,
        settlementNetAmount: collected.settlementNetAmount,
        unpaidAmount: collected.unpaidPeriodicAmount,
        utilityAmount: rentResult.utilityAmount,
        damageAmount: dto.damageDeduction ?? 0,
        depositAppliedAmount: 0,
        depositReturnedAmount: collected.depositResult.refundedAmount,
        outstandingAmount: addMoney(
          collected.unpaidPeriodicAmount,
          Math.max(0, collected.settlementNetAmount),
        ),
        status: SettlementStatus.SETTLED,
      }),
    );
  }

  /** 结算完成后的状态机推进：验收单 SETTLED、房间 VACANT、租约 TERMINATED，并发出结算事件 */
  private async finalizeTermination(
    lease: Lease,
    checkout: Checkout,
    settlementBill: Bill | null,
    manager: EntityManager,
  ) {
    await manager.getRepository(Checkout).update(checkout.id, {
      status: CheckoutStatus.SETTLED,
      settlementBillId: settlementBill?.id ?? null,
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
        payload: { checkoutId: checkout.id, leaseId: lease.id },
      },
      manager,
    );
  }

  /**
   * 押金退出：每笔已收押金全额记 REFUND 并产出结算账单负项。
   * 抵扣不发生在这里——定损/违约金/水电等全部在结算账单轧差中扣减；
   * 未结清的押金账单作废（退租后不再收取押金）。
   */
  private async settleDeposits(
    lease: Lease,
    refundMethod: PaymentMethod | undefined,
    checkoutId: string,
    operatorId: string,
    terminateDate: Date,
    manager: EntityManager,
  ): Promise<{ items: Array<Partial<BillItem>>; refundedAmount: number }> {
    // 押金实收以账单收款为准同步 CHARGE 流水（流水是唯一事实源）
    const initialDeposits = await this.depositService.findByLeaseId(
      lease.id,
      manager,
    );
    for (const deposit of initialDeposits) {
      if (
        [
          DepositStatus.UNPAID,
          DepositStatus.PARTIAL,
          DepositStatus.PAID,
        ].includes(deposit.status)
      ) {
        // 押金实收以账单收款为准同步 CHARGE 流水（账单口径实收 = 押金已收 − 非账单渠道已收）
        const nonBillCharged = await this.depositService.nonBillChargeTotal(
          deposit.id,
          manager,
        );
        await this.depositService.syncChargeFromBill(
          deposit.id,
          subMoney(deposit.paidAmount, nonBillCharged),
          manager,
          operatorId,
        );
      }
    }

    const deposits = await this.depositService.findByLeaseId(lease.id, manager);
    const items: Array<Partial<BillItem>> = [];
    let refundedAmount = 0;
    for (const deposit of deposits) {
      await this.voidDepositBillIfOpen(deposit, manager);
      if (deposit.paidAmount <= 0) {
        if (deposit.status === DepositStatus.UNPAID) {
          await this.depositService.remove(deposit.id, manager);
        }
        continue;
      }
      items.push({
        category: BillCategory.DEPOSIT,
        name: `应退押金（${deposit.type === DepositType.KEY ? '钥匙押金' : '房租押金'}）`,
        amount: -deposit.paidAmount,
        periodStart: terminateDate,
        periodEnd: terminateDate,
      });
      await this.depositService.recordTransaction(
        {
          depositId: deposit.id,
          type: DepositTransactionType.REFUND,
          amount: deposit.paidAmount,
          method: refundMethod ?? PaymentMethod.BANK_TRANSFER,
          operatorId,
          checkoutId,
          note: '退租清算：按已收押金全额退付，扣减见结算账单',
        },
        manager,
      );
      refundedAmount = addMoney(refundedAmount, deposit.paidAmount);
      await this.outbox.record(
        {
          eventType: DomainEventType.DepositSettled,
          aggregateType: AggregateType.Deposit,
          aggregateId: deposit.id,
          payload: { depositId: deposit.id, leaseId: lease.id },
        },
        manager,
      );
    }
    return { items, refundedAmount };
  }

  /**
   * 作废未结清的押金应收（条目清零留痕；已结清部分保留）。
   * 存量独立押金账单整单作废；首期合并账单仅收敛押金条目为账单口径已收额
   * （退租后押金不再收取，租金条目不受影响），并重算账单总额与状态。
   */
  private async voidDepositBillIfOpen(
    deposit: Deposit,
    manager: EntityManager,
  ) {
    if (!deposit.billId) return;
    const bill = await manager.getRepository(Bill).findOne({
      where: { id: deposit.billId },
      relations: { items: true, payments: true },
    });
    if (
      !bill ||
      (bill.status !== BillStatus.UNPAID && bill.status !== BillStatus.PENDING)
    ) {
      return;
    }
    if (bill.source === BillSource.DEPOSIT) {
      await manager
        .getRepository(BillItem)
        .update({ billId: bill.id }, { amount: 0 });
      await manager.getRepository(Bill).update(bill.id, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
      return;
    }
    if (!deposit.itemId) return;
    const item = (bill.items ?? []).find(
      (candidate) => candidate.id === deposit.itemId,
    );
    if (!item) return;
    const netPaidAmount = addMoney(
      bill.openingPaidAmount ?? 0,
      ...bill.payments.map((payment) =>
        addMoney(payment.amount, payment.discountAmount),
      ),
    );
    const share = allocateDepositShares(bill.items ?? [], netPaidAmount).get(
      deposit.itemId,
    );
    await manager
      .getRepository(BillItem)
      .update(item.id, { amount: share ?? 0 });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
  }

  /** 退租轧差结算账单：正项补收、负项退付；无任何条目时不建单。 */
  private async createSettlementBill(
    lease: Lease,
    terminateDate: Date,
    items: Array<Partial<BillItem>>,
    manager: EntityManager,
  ): Promise<Bill | null> {
    if (items.length === 0) return null;
    const bill = await manager.getRepository(Bill).save(
      manager.getRepository(Bill).create({
        leaseId: lease.id,
        name: billDisplayNameOf({
          source: BillSource.SETTLEMENT,
          billingDate: terminateDate,
        }),
        billingDate: terminateDate,
        dueDate: terminateDate,
        source: BillSource.SETTLEMENT,
        status: BillStatus.UNPAID,
      }),
    );
    await manager
      .getRepository(BillItem)
      .save(
        items.map((item) =>
          manager.getRepository(BillItem).create({ ...item, billId: bill.id }),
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
    return bill;
  }

  /** 周期账单未收余额：退租后保留待收，按原额走正常收款流程。 */
  private async sumUnpaidPeriodic(
    leaseId: string,
    manager: EntityManager,
  ): Promise<number> {
    const bills = await manager.getRepository(Bill).find({
      where: {
        leaseId,
        source: BillSource.PERIODIC,
        status: In([BillStatus.UNPAID, BillStatus.PENDING]),
      },
    });
    return addMoney(
      ...bills.map((bill) =>
        Math.max(0, subMoney(bill.totalAmount, bill.paidAmount)),
      ),
    );
  }

  /**
   * 作废结算（B-8 / F-19）：结算单置 VOID（留痕）→ 验收单置 VOID →
   * 结算账单作废、押金退付流水负冲 → 租约/合同回退至结算前状态、房间回退非 VACANT →
   * 允许重新结算生成新结算单。
   * 口径：仅回退状态机与押金流水；已发生的收款/退付流水保留留痕。
   */
  async void(id: string, reason: string) {
    await this.dataSource.transaction(async (manager) => {
      // 锁定验收单行后再校验状态，拦截并发重复作废（否则押金退付流水会被双倍负冲）
      const checkout = await manager.getRepository(Checkout).findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!checkout) throw new NotFoundException('验收单不存在');
      if (checkout.status !== CheckoutStatus.SETTLED) {
        throw new BadRequestException('仅已结算的验收单可以作废');
      }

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

  /** 租客侧回退：结算账单作废、押金退付流水负冲、租约回退生效、房间回退占用 */
  private async revertLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    // 结算账单强制作废（条目清零、总额清零；已发生的收款/退付流水保留留痕）
    if (checkout.settlementBillId) {
      await manager
        .getRepository(BillItem)
        .update({ billId: checkout.settlementBillId }, { amount: 0 });
      await manager.getRepository(Bill).update(checkout.settlementBillId, {
        status: BillStatus.VOID,
        totalAmount: 0,
      });
    }
    await this.reverseDepositRefunds(checkout.id, manager);

    // 锁定租约行后回退，与 terminateLease 的加锁顺序一致，串行化并发结算/作废
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: checkout.leaseId! },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease || lease.status !== LeaseStatus.TERMINATED) return;
    // 不定期租约（无结束日）回退为 ACTIVE；固定期限按结束日是否已过判定
    const restored =
      lease.endDate !== null &&
      startOfDay(lease.endDate).isBefore(startOfDay(new Date()), 'day')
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

  /** 按验收单负冲本次押金退付流水（负金额留痕），押金恢复可用后允许重新结算。 */
  private async reverseDepositRefunds(
    checkoutId: string,
    manager: EntityManager,
  ) {
    const transactions = await manager
      .getRepository(DepositTransaction)
      .find({ where: { checkoutId } });
    for (const transaction of transactions) {
      if (transaction.amount <= 0) continue;
      await this.depositService.recordTransaction(
        {
          depositId: transaction.depositId,
          type: transaction.type,
          amount: -transaction.amount,
          method: transaction.method ?? null,
          checkoutId,
          note: '结算作废冲回',
        },
        manager,
      );
    }
  }

  /** 房东侧回退：合同回退生效、恢复当前合同指针、房间回退占用 */
  private async revertMasterLeaseTermination(
    checkout: Checkout,
    manager: EntityManager,
  ) {
    // 锁定合同行后回退，与终止拿房合同的加锁顺序一致，串行化并发结算/作废
    const masterLease = await manager.getRepository(MasterLease).findOne({
      where: { id: checkout.masterLeaseId! },
      lock: { mode: 'pessimistic_write' },
    });
    if (!masterLease || masterLease.status !== MasterLeaseStatus.TERMINATED)
      return;
    const restored = startOfDay(masterLease.endDate).isBefore(
      startOfDay(new Date()),
      'day',
    )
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
}

/** 提前退租违约金/赔偿：租客单方罚押金等额，房东单方赔押金等额 */
function resolvePenaltyAmounts(
  context: TerminationContext,
  dto: TerminateLeaseDto,
): PenaltyAmounts {
  const deposit = context.lease.depositAmount;
  return {
    tenantPenaltyAmount:
      context.isEarly && dto.terminationReason === TerminationReason.TENANT
        ? deposit
        : 0,
    landlordCompensationAmount:
      context.isEarly && dto.terminationReason === TerminationReason.LANDLORD
        ? deposit
        : 0,
  };
}

/** 退租结算接口出参：汇总上下文、快照与金额口径 */
function buildTerminationResult(input: {
  context: TerminationContext;
  dto: TerminateLeaseDto;
  amounts: PenaltyAmounts;
  collected: CollectedSettlement;
  settlement: Settlement;
}) {
  const { context, dto, amounts, collected, settlement } = input;
  const { rentResult } = collected;
  return {
    leaseId: context.lease.id,
    checkoutId: context.checkout.id,
    settlementId: settlement.id,
    settlementBillId: collected.settlementBill?.id ?? null,
    settlementNetAmount: collected.settlementNetAmount,
    isEarly: context.isEarly,
    terminationReason: dto.terminationReason ?? null,
    tenantPenaltyAmount: amounts.tenantPenaltyAmount,
    landlordCompensationAmount: amounts.landlordCompensationAmount,
    rentSettlementMode: rentResult.rentSettlementMode,
    dailyRent: rentResult.dailyRent,
    dailyRentStartDate: rentResult.dailyRentStartDate,
    dailyRentDays: rentResult.dailyRentDays,
    rentAdjustmentAmount: rentResult.rentAdjustmentAmount,
    utilityAmount: rentResult.utilityAmount,
    damageAmount: dto.damageDeduction ?? 0,
    depositReturnedAmount: collected.depositResult.refundedAmount,
    unpaidPeriodicAmount: collected.unpaidPeriodicAmount,
    outstandingAmount: addMoney(
      collected.unpaidPeriodicAmount,
      Math.max(0, collected.settlementNetAmount),
    ),
  };
}

/** 定损/违约金/赔偿一次性列项（保留业务依据），在结算账单轧差中完成扣减。 */
function buildLiabilityItems(input: {
  terminateDate: Date;
  damageDeduction: number;
  tenantPenaltyAmount: number;
  landlordCompensationAmount: number;
}): Array<Partial<BillItem>> {
  const items: Array<Partial<BillItem>> = [];
  if (input.damageDeduction > 0) {
    items.push({
      category: BillCategory.OTHER,
      name: '损坏扣款（验收定损）',
      amount: input.damageDeduction,
      periodStart: input.terminateDate,
      periodEnd: input.terminateDate,
    });
  }
  if (input.tenantPenaltyAmount > 0) {
    items.push({
      category: BillCategory.OTHER,
      name: '提前退租违约金（租客单方，房租押金等额）',
      amount: input.tenantPenaltyAmount,
      periodStart: input.terminateDate,
      periodEnd: input.terminateDate,
    });
  }
  if (input.landlordCompensationAmount > 0) {
    items.push({
      category: BillCategory.OTHER,
      name: '提前退租赔偿（房东单方，房租押金等额）',
      amount: -input.landlordCompensationAmount,
      periodStart: input.terminateDate,
      periodEnd: input.terminateDate,
    });
  }
  return items;
}
