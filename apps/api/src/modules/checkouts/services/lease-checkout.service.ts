import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { startOfDay } from '../../../common/utils/date.util';
import { RoomLifecycleService } from '../../apartments';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillItem } from '../../bills/entities/bill-item.entity';
import {
  PaymentsService,
  allocateBillRef,
  billDisplayNameOf,
} from '../../bills';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease, LeaseStatus } from '../../leases/entities/lease.entity';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { SettleCheckoutDto } from '../dto/settle-checkout.dto';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';
import { InitiateTerminationResultDto } from '../dto/initiate-termination-result.dto';
import { Checkout, CheckoutStatus } from '../entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';
import { TerminationReason } from '../termination-reason.enum';
import {
  assertEarlyTerminationReason,
  buildLiabilityItems,
  buildTerminationResult,
  isEarlyTermination,
  resolvePenaltyAmounts,
  settlementNetAmountOf,
} from './checkout-settlement';
import type {
  CollectedSettlement,
  LeaseSettlementInput,
  PenaltyAmounts,
  TerminationContext,
} from './checkout-settlement.types';
import { DepositSettlementService } from './deposit-settlement.service';
import { RentSettlementService } from './rent-settlement.service';

/**
 * 租客侧退租结算编排（B-7/B-8）：验收 → 退租轧差结算账单 → 押金全额退付 → 结算单快照。
 * 结算口径：原周期账单完全不动（退租后按原额走正常收款）；
 * 租金多退少补、尾期水电、定损、违约金、赔偿与应退押金全部在一张结算账单中轧差，
 * 净额为正=租客补收、为负=退付租客。
 */
@Injectable()
export class LeaseCheckoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rentSettlement: RentSettlementService,
    private readonly depositSettlement: DepositSettlementService,
    private readonly paymentsService: PaymentsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /**
   * 租客侧退租（两阶段流程）：
   * - initiateOnly=true：只发起退租——租约进入 TERMINATING（退租中：停止自动出账，
   *   由退租流程接管）并生成「待结算」验收单；结算完成后租约才终止、房间才释放；
   * - 缺省：兼容一次性退租编排（验收 → 清算 → 释放同事务完成）。
   */
  async terminateLease(
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ): Promise<TerminateLeaseResultDto | InitiateTerminationResultDto> {
    return this.dataSource.transaction(async (manager) => {
      const context = await this.loadTerminationContext(leaseId, dto, manager);
      if (dto.initiateOnly) {
        // 房间保持占用（退租完成时才释放）；仅租约状态进入退租中
        await manager.getRepository(Lease).update(context.lease.id, {
          status: LeaseStatus.TERMINATING,
        });
        return {
          leaseId: context.lease.id,
          checkoutId: context.checkout.id,
          isEarly: context.isEarly,
          terminationReason: dto.terminationReason ?? null,
        };
      }
      return this.processLeaseTermination(context, dto, operatorId, manager);
    });
  }

  /**
   * 办理退租结算（退房结算页提交）：录入定损/终表读数/租金结算方式/押金退付方式，
   * 生成轧差结算账单与结算单快照，验收单推进为已结算；
   * 结算完成时终止租约、释放房间（发起退租时租约保持生效）。
   */
  async settleCheckout(
    checkoutId: string,
    operatorId: string,
    dto: SettleCheckoutDto,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const checkout = await manager.getRepository(Checkout).findOne({
        where: { id: checkoutId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!checkout) throw new NotFoundException('验收单不存在');
      if (checkout.status !== CheckoutStatus.INSPECTED)
        throw new BadRequestException('仅待结算的验收单可以办理结算');
      if (!checkout.leaseId)
        throw new BadRequestException('房东侧结算在退房时一步完成，无需办理');
      const lease = await manager.getRepository(Lease).findOne({
        where: { id: checkout.leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease) throw new NotFoundException('租约不存在');

      const terminateDate =
        checkout.terminateDate ?? startOfDay(new Date()).toDate();
      const isEarly = isEarlyTermination(lease.endDate, terminateDate);

      // 结算时录入验收与终表事实（发起退租时只记录日期与发起方式）
      await manager.getRepository(Checkout).update(checkoutId, {
        inspectionNote: dto.inspectionNote ?? null,
        damageDeduction: dto.damageDeduction ?? 0,
        finalWaterReading: dto.finalWaterReading ?? null,
        finalPowerReading: dto.finalPowerReading ?? null,
      });

      const context: TerminationContext = {
        lease,
        terminateDate,
        isEarly,
        checkout,
      };
      const input: LeaseSettlementInput = {
        ...dto,
        terminationReason:
          (checkout.terminationReason as TerminationReason | undefined) ?? null,
      };
      const amounts = resolvePenaltyAmounts({
        depositAmount: lease.depositAmount,
        isEarly,
        terminationReason: input.terminationReason,
      });
      const collected = await this.collectSettlement(
        context,
        input,
        operatorId,
        amounts,
        manager,
      );
      const settlement = await this.saveSettlementSnapshot(
        { context, dto: input, amounts, collected },
        manager,
      );
      await this.finalizeTermination(
        lease,
        checkout,
        collected.settlementBill,
        manager,
      );
      return buildTerminationResult({
        context,
        dto: input,
        amounts,
        collected,
        settlement,
      });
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
      relations: { room: { apartment: true } },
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
    // 防重复发起：已有待结算验收单时先完成或作废结算（两阶段流程下租约仍生效，靠此守卫拦截）
    const pendingCheckout = await manager.getRepository(Checkout).findOne({
      where: { leaseId, status: CheckoutStatus.INSPECTED },
    });
    if (pendingCheckout) {
      throw new BadRequestException(
        '该租约已有待结算的退租单，请在退房结算页完成结算或作废后再操作',
      );
    }

    const terminateDate = dto.terminateDate
      ? startOfDay(dto.terminateDate).toDate()
      : startOfDay(new Date()).toDate();
    const isEarly = isEarlyTermination(lease.endDate, terminateDate);
    assertEarlyTerminationReason(isEarly, dto.terminationReason);

    const checkout = await manager.getRepository(Checkout).save(
      manager.getRepository(Checkout).create({
        leaseId,
        status: CheckoutStatus.INSPECTED,
        inspectionNote: dto.inspectionNote ?? null,
        damageDeduction: dto.damageDeduction ?? 0,
        terminateDate,
        finalWaterReading: dto.finalWaterReading ?? null,
        finalPowerReading: dto.finalPowerReading ?? null,
        terminationReason: dto.terminationReason ?? null,
      }),
    );
    return { lease, terminateDate, isEarly, checkout };
  }

  /** 编排退租结算：汇总结算条目 → 生成结算账单 → 保存结算快照 → 推进状态机 */
  private async processLeaseTermination(
    context: TerminationContext,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const amounts = resolvePenaltyAmounts({
      depositAmount: context.lease.depositAmount,
      isEarly: context.isEarly,
      terminationReason: dto.terminationReason,
    });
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
    dto: LeaseSettlementInput,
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
    const depositResult = await this.depositSettlement.settleDeposits(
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
      settlementNetAmount: settlementNetAmountOf(items),
      unpaidPeriodicAmount: await this.sumUnpaidPeriodic(lease.id, manager),
    };
  }

  /** 保存结算单快照（SETTLED），记录轧差口径的全部金额字段 */
  private async saveSettlementSnapshot(
    input: {
      context: TerminationContext;
      dto: LeaseSettlementInput;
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
    await this.roomLifecycle.releaseRoom(manager, lease.roomId);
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
        ref: await allocateBillRef(manager, terminateDate),
        name: billDisplayNameOf({
          source: BillSource.SETTLEMENT,
          billingDate: terminateDate,
          apartmentName: lease.room?.apartment?.name,
          roomNo: lease.room?.roomNo,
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
}
