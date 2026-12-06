import type { CheckoutPaymentQuoteDto } from '../dto/checkout-payment-quote.dto';
import { settlementCashPermissions } from '../../identity/permissions.constants';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { KeyDepositsService } from '../../leases';
import { BillCategory } from '../../bills/entities/receivable.types';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { RoomLifecycleService } from '../../apartments';
import {
  Bill,
  BillSource,
  BillStatus,
  requireBillAmount,
} from '../../bills/entities/bill.entity';
import {
  BillingEngineService,
  PaymentsService,
  SettlementBillService,
} from '../../bills';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
} from '../../leases/entities/lease.entity';
import { LeaseLifecycleService } from '../../leases';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { SettleCheckoutDto } from '../dto/settle-checkout.dto';
import { TerminateLeaseResultDto } from '../dto/terminate-lease-result.dto';
import { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { Checkout, CheckoutStatus } from '../entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';
import {
  assertEarlyTerminationReason,
  buildLiabilityItems,
  buildTerminationResult,
  isEarlyTermination,
  terminationLiabilityEndDate,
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

class SettlementQuoteChangedException extends ManualSettlementRequiredException {}

class CheckoutPaymentQuote extends Error {
  constructor(readonly quote: CheckoutPaymentQuoteDto) {
    super('Checkout payment quote');
  }
}

/**
 * 租客退租意向与现场结算。结算将租金差额、尾期水电、定损、
 * 违约金、赔偿及应退押金轧差，记录净收付后终止租约。
 */
@Injectable()
export class LeaseCheckoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly rentSettlement: RentSettlementService,
    private readonly depositSettlement: DepositSettlementService,
    private readonly settlementBills: SettlementBillService,
    private readonly payments: PaymentsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly leaseLifecycle: LeaseLifecycleService,
    private readonly outbox: OutboxPublisher,
    private readonly keyDeposits: KeyDepositsService,
    private readonly billingEngine: BillingEngineService,
  ) {}

  /** 登记退租意向并标记房间待退房，在行锁内防止重复登记。 */
  async scheduleCheckout(leaseId: string, plan: LeaseCheckoutPlanDto) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockEffectiveLease(leaseId, manager);
      if (lease.checkoutPlan)
        throw new BadRequestException('已登记退租，请先取消原退租计划');
      const terminateDate = this.resolveTerminationDate(
        lease,
        plan.terminateDate,
      );
      assertEarlyTerminationReason(
        isEarlyTermination(terminationLiabilityEndDate(lease), terminateDate),
        plan.terminationReason,
      );
      await this.leaseLifecycle.setCheckoutPlan(manager, leaseId, plan);
      await this.roomLifecycle.setCheckoutPlanned(
        manager,
        lease.roomId,
        lease.startDate,
        true,
      );
      return plan;
    });
  }

  /** 取消退租只移除意向，已结算的租约不可取消。 */
  async cancelCheckout(leaseId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const lease = await this.lockEffectiveLease(leaseId, manager);
      if (lease.checkoutPlan) {
        await this.leaseLifecycle.setCheckoutPlan(manager, leaseId, null);
        await this.roomLifecycle.setCheckoutPlanned(
          manager,
          lease.roomId,
          lease.startDate,
          false,
        );
      }
    });
  }

  /** 在约定退租日补齐周期账单，返回需要在办理窗口收款的明细。 */
  prepareCheckoutBills(leaseId: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await this.lockEffectiveLease(leaseId, manager);
      const plan = this.requireDuePlan(lease);
      this.assertHandoverComplete(lease);
      await this.generateCheckoutBills(
        lease.id,
        this.resolveTerminationDate(lease, plan.terminateDate),
        manager,
      );
      return this.findUnpaidPeriodic(leaseId, manager);
    });
  }

  /** 用正式结算的输入和计算试算，回滚临时验收及押金变更。 */
  async quoteCheckoutPayment(
    leaseId: string,
    dto: SettleCheckoutDto,
    operatorId: string,
  ) {
    try {
      await this.dataSource.transaction(async (manager) => {
        const lease = await this.lockEffectiveLease(leaseId, manager);
        const input = this.plannedSettlement(lease, dto);
        this.assertHandoverComplete(lease);
        const terminateDate = this.resolveTerminationDate(
          lease,
          input.terminateDate,
        );
        const isEarly = isEarlyTermination(
          terminationLiabilityEndDate(lease),
          terminateDate,
        );
        assertEarlyTerminationReason(isEarly, input.terminationReason);
        if ((await this.sumUnpaidPeriodic(leaseId, manager)) > 0)
          throw new ManualSettlementRequiredException('请先结清历史账单再试算');
        const context = await this.createTerminationContext(
          lease,
          input,
          terminateDate,
          isEarly,
          manager,
        );
        const { items } = await this.buildSettlementItems(
          context,
          input,
          operatorId,
          manager,
        );
        throw new CheckoutPaymentQuote({
          netAmount: settlementNetAmountOf(items),
          items: items.map((item) => ({
            name: item.name ?? '结算费用',
            amount: item.amount ?? 0,
          })),
        });
      });
    } catch (error) {
      if (error instanceof CheckoutPaymentQuote) return error.quote;
      throw error;
    }
    throw new Error('退租结算试算未返回净额');
  }

  /** 从约定退租日开始可现场结算，日期及责任以已登记的计划为准。 */
  async settleCheckoutPlan(
    leaseId: string,
    dto: SettleCheckoutDto,
    operatorId: string,
    cashPermissions = settlementCashPermissions(),
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const lease = await this.lockEffectiveLease(leaseId, manager);
      return this.settleLockedLease(
        lease,
        { ...this.plannedSettlement(lease, dto), ...cashPermissions },
        operatorId,
        manager,
      );
    });
    if (result instanceof ManualSettlementRequiredException) throw result;
    return result;
  }

  /** 强制清退的自动结算与补账分别提交，欠费时保留已生成的应收。 */
  async terminateLease(
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ): Promise<TerminateLeaseResultDto> {
    const result = await this.dataSource.transaction((manager) =>
      this.terminateInTransaction(leaseId, dto, operatorId, manager),
    );
    if (result instanceof ManualSettlementRequiredException) throw result;
    return result;
  }

  /** 读取原房结算预览，不登记验收、押金或现金流水。 */
  previewTransfer(
    leaseId: string,
    date: string,
    dto: SettleCheckoutDto & {
      roomDepositAmount?: number;
      finalWaterReading: number;
      finalPowerReading: number;
    },
  ) {
    return this.rentSettlement.previewTransfer(leaseId, date, dto);
  }

  /** 换房与自动清退在同一租约锁内核对欠费并办理现场结算。 */
  async terminateInTransaction(
    leaseId: string,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const lease = await this.lockEffectiveLease(leaseId, manager);
    if (lease.checkoutPlan)
      throw new BadRequestException('已登记退租，请办理退租结算或取消退租');
    return this.settleLockedLease(lease, dto, operatorId, manager);
  }

  /** 与正式提交一致地带入退租计划，并区分沿用与清空验收字段。 */
  private plannedSettlement(
    lease: Lease,
    dto: SettleCheckoutDto,
  ): LeaseSettlementInput {
    const plan = this.requireDuePlan(lease);
    const {
      damageDeduction = plan.inspection?.damageDeduction,
      finalWaterReading = plan.inspection?.finalWaterReading,
      finalPowerReading = plan.inspection?.finalPowerReading,
      inspectionNote = plan.inspection?.inspectionNote,
    } = dto;
    return {
      ...dto,
      ...plan,
      damageDeduction,
      finalWaterReading,
      finalPowerReading,
      inspectionNote,
    };
  }

  private requireDuePlan(lease: Lease) {
    const plan = lease.checkoutPlan;
    if (!plan) throw new BadRequestException('请先发起退租');
    if (startOfDay(plan.terminateDate).isAfter(businessDateStart(), 'day'))
      throw new BadRequestException('尚未到约定退租日，不能办理退租结算');
    return plan;
  }

  /** 所有租客退租入口先锁定同一租约，串行处理登记、取消和结算。 */
  private async lockEffectiveLease(leaseId: string, manager: EntityManager) {
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (!EFFECTIVE_LEASE_STATUSES.includes(lease.status))
      throw new BadRequestException('租约当前状态无法办理退租');
    return lease;
  }

  private resolveTerminationDate(lease: Lease, value?: string) {
    const date = startOfDay(value ?? businessDateStart());
    if (date.isBefore(startOfDay(lease.startDate), 'day'))
      throw new BadRequestException('退租日不能早于起租日');
    return date.toDate();
  }

  /** 现场结算时才生成验收单和结算单，支付及房态变更一并提交。 */
  private async settleLockedLease(
    lease: Lease,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    this.assertHandoverComplete(lease);
    const terminateDate = this.resolveTerminationDate(lease, dto.terminateDate);
    const isEarly = isEarlyTermination(
      terminationLiabilityEndDate(lease),
      terminateDate,
    );
    assertEarlyTerminationReason(isEarly, dto.terminationReason);
    await this.generateCheckoutBills(lease.id, terminateDate, manager);
    const outstanding = await this.sumUnpaidPeriodic(lease.id, manager);
    if (outstanding > 0)
      return new ManualSettlementRequiredException(
        `仍有周期账单未结清 ¥${outstanding.toFixed(2)}，请先现场收讫`,
      );
    /** 补账后若净额发生变化，保留补出的账单供再次核对，撤销本次验收与结算。 */
    const settle = async (settlementManager: EntityManager) => {
      const context = await this.createTerminationContext(
        lease,
        dto,
        terminateDate,
        isEarly,
        settlementManager,
      );
      return this.processLeaseTermination(
        context,
        dto,
        operatorId,
        settlementManager,
      );
    };
    if (dto.expectedNetAmount == null) return settle(manager);
    try {
      return await manager.transaction(settle);
    } catch (error) {
      if (error instanceof SettlementQuoteChangedException) return error;
      throw error;
    }
  }

  /** 迁入租约只有完成收费、押金和表计接续后才可以结算。 */
  private assertHandoverComplete(lease: Lease) {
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
  }

  /** 验收信息与最终结算保存在同一事务内。 */
  private async createTerminationContext(
    lease: Lease,
    dto: LeaseSettlementInput,
    terminateDate: Date,
    isEarly: boolean,
    manager: EntityManager,
  ): Promise<TerminationContext> {
    const checkout = await manager.getRepository(Checkout).save(
      manager.getRepository(Checkout).create({
        leaseId: lease.id,
        status: CheckoutStatus.INSPECTED,
        returnedKeyCount: dto.returnedKeyCount ?? null,
        keyRefundAmount: dto.keyRefundAmount ?? null,
        inspectionNote: dto.inspectionNote ?? null,
        damageDeduction: dto.damageDeduction ?? 0,
        terminateDate,
        finalWaterReading: dto.finalWaterReading ?? null,
        finalPowerReading: dto.finalPowerReading ?? null,
        terminationReason: dto.terminationReason ?? null,
      }),
    );
    if (dto.extraFees?.length) {
      await manager.query(
        `INSERT INTO checkout_extra_fees ("checkoutId",position,name,amount,note)
        SELECT $1, position, fee->>'name', (fee->>'amount')::numeric, fee->>'note'
        FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY f(fee,position)`,
        [checkout.id, JSON.stringify(dto.extraFees)],
      );
    }
    return { lease, terminateDate, isEarly, checkout };
  }

  /** 编排退租结算：汇总结算条目 → 生成结算账单 → 保存结算快照 → 推进状态机 */
  private async processLeaseTermination(
    context: TerminationContext,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const { items, amounts, rentResult, depositResult } =
      await this.buildSettlementItems(context, dto, operatorId, manager);
    const { lease, terminateDate } = context;
    const settlementBill = await this.settlementBills.createSettlementBill(
      { lease, terminateDate, items },
      manager,
    );
    // 遗留待抄表周期账单的水电已由尾期水电兜底，置零确认使原账单脱离待抄表。
    await this.settlementBills.supersedePendingUtilityBills(lease.id, manager);
    const collected: CollectedSettlement = {
      rentResult,
      depositResult,
      settlementBillIds: settlementBill?.billIds ?? [],
      settlementNetAmount: settlementNetAmountOf(items),
      unpaidPeriodicAmount: await this.sumUnpaidPeriodic(lease.id, manager),
    };
    await this.settleCashMovement(
      context.lease.id,
      collected,
      dto,
      operatorId,
      manager,
    );
    const settlement = await this.saveSettlementSnapshot(
      { context, dto, amounts, collected },
      manager,
    );
    await this.finalizeTermination(
      context.lease,
      context.checkout,
      collected.settlementBillIds,
      manager,
      dto.moveOutOn,
    );
    return buildTerminationResult({
      context,
      dto,
      amounts,
      collected,
      settlement,
    });
  }

  /** 用同一组租金、尾期水电、押金和扣款条目试算或生成结算单。 */
  private async buildSettlementItems(
    context: TerminationContext,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const { lease, terminateDate, checkout } = context;
    const amounts = resolvePenaltyAmounts({
      depositAmount: lease.depositAmount,
      isEarly: context.isEarly,
      terminationReason: dto.terminationReason,
    });
    const rentResult = await this.rentSettlement.buildSettlementItems(
      lease,
      dto,
      terminateDate,
      checkout.id,
      manager,
    );
    await this.keyDeposits.prepareCheckout(
      lease.id,
      dto.returnedKeyCount,
      dto.keyRefundAmount,
      checkout.id,
      operatorId,
      manager,
    );
    const depositResult = await this.depositSettlement.settleDeposits(
      lease,
      dto.refundMethod,
      checkout.id,
      operatorId,
      terminateDate,
      manager,
      dto.transferRoomDeposit,
    );
    const items = [
      ...(dto.extraFees ?? []).map((fee) => ({
        category: BillCategory.FEE,
        name: fee.name.trim(),
        amount: fee.amount,
        note: fee.note?.trim(),
        periodStart: terminateDate,
        periodEnd: terminateDate,
      })),
      ...rentResult.rentItems,
      ...rentResult.utilityItems,
      ...depositResult.items,
      ...buildLiabilityItems({
        terminateDate,
        damageDeduction: dto.damageDeduction ?? 0,
        ...amounts,
      }),
    ];
    return { items, amounts, rentResult, depositResult };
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
        terminationReason: dto.terminationReason ?? null,
        isEarly: context.isEarly,
        signedEndDate:
          context.lease.signedEndDate ??
          context.lease.originalEndDate ??
          context.lease.endDate,
        liabilityEndDate: terminationLiabilityEndDate(context.lease),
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

  /** 结算完成后释放房间为可出租、终止租约并发出结算事件 */
  private async finalizeTermination(
    lease: Lease,
    checkout: Checkout,
    settlementBillIds: string[],
    manager: EntityManager,
    moveOutOn?: string,
  ) {
    const updated = await manager.getRepository(Checkout).update(
      { id: checkout.id, status: CheckoutStatus.INSPECTED },
      {
        status: CheckoutStatus.SETTLED,
      },
    );
    if (!updated.affected) {
      throw new BadRequestException('验收单状态已变化，不能重复完成结算');
    }
    if (settlementBillIds.length) {
      await manager.query(
        `INSERT INTO checkout_settlement_bills ("checkoutId","billId",position)
        SELECT $1, id, position FROM unnest($2::uuid[]) WITH ORDINALITY b(id,position)`,
        [checkout.id, settlementBillIds],
      );
    }
    await this.roomLifecycle.releaseRoom(manager, lease.roomId, moveOutOn);
    const early = isEarlyTermination(
      terminationLiabilityEndDate(lease),
      checkout.terminateDate ?? startOfDay(businessDateStart()).toDate(),
    );
    await this.leaseLifecycle.completeTermination(
      manager,
      lease.id,
      early,
      moveOutOn,
    );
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

  /** 本次轧差净额必须当场收讫或退付，随后账单须处于已结清状态。 */
  private async settleCashMovement(
    leaseId: string,
    collected: CollectedSettlement,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ): Promise<void> {
    const net = collected.settlementNetAmount;
    if (dto.expectedNetAmount != null && dto.expectedNetAmount !== net)
      throw new SettlementQuoteChangedException(
        '结算金额已变化，请返回确认页重新核对',
      );
    if (net > 0 && dto.canCollect === false)
      throw new ForbiddenException(
        '本次结算需要补收，请交有收款权限的人员办结',
      );
    if (net < 0 && dto.canRefund === false)
      throw new ForbiddenException(
        '本次结算需要退付，请保存验收记录并交管理员办结',
      );
    if (dto.paymentAmount && net <= 0)
      throw new ManualSettlementRequiredException(
        '本次结算无需补收，请返回核对结算方向',
      );
    if (net > 0 && (!dto.paymentMethod || (dto.paymentAmount ?? 0) < net))
      throw new ManualSettlementRequiredException(
        `本次结算须现场补收 ¥${net.toFixed(2)} 并登记收款方式`,
      );
    if (net < 0 && !dto.refundMethod)
      throw new ManualSettlementRequiredException(
        '本次结算存在净退付，请登记退付方式',
      );
    if (net > 0) {
      await this.payments.recordLeasePayment(
        leaseId,
        operatorId,
        {
          amount: dto.paymentAmount!,
          method: dto.paymentMethod!,
          note: dto.paymentNote?.trim() || '退租现场结清',
        },
        manager,
        collected.settlementBillIds,
      );
    }
    for (const billId of collected.settlementBillIds) {
      const bill = await manager
        .getRepository(Bill)
        .findOneByOrFail({ id: billId });
      const remaining = subMoney(requireBillAmount(bill), bill.paidAmount);
      if (remaining < 0)
        await this.payments.recordRefund(
          billId,
          operatorId,
          { amount: -remaining, method: dto.refundMethod! },
          manager,
        );
      const updated = await manager
        .getRepository(Bill)
        .findOneByOrFail({ id: billId });
      if (updated.status !== BillStatus.PAID)
        throw new BadRequestException('退租费用尚未结清，不能完成退租');
    }
  }

  private async generateCheckoutBills(
    leaseId: string,
    terminateDate: Date,
    manager: EntityManager,
  ) {
    await this.billingEngine.billUpTo(leaseId, {
      manager,
      horizon: terminateDate,
      forTermination: true,
    });
  }

  private async sumUnpaidPeriodic(leaseId: string, manager: EntityManager) {
    const bills = await this.findUnpaidPeriodic(leaseId, manager);
    return addMoney(
      ...bills.map((bill) =>
        subMoney(requireBillAmount(bill), bill.paidAmount),
      ),
    );
  }

  /** 结算拦截和窗口明细共用同一组有待收余额的账单。 */
  private async findUnpaidPeriodic(leaseId: string, manager: EntityManager) {
    const bills = await manager.getRepository(Bill).find({
      order: { dueDate: 'ASC', ref: 'ASC' },
      where: {
        leaseId,
        category: Not(BillCategory.DEPOSIT),
        source: In([
          BillSource.HISTORY,
          BillSource.INITIAL,
          BillSource.PERIODIC,
          BillSource.EXTRA,
        ]),
        status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
      },
    });
    return bills.filter(
      (bill) => bill.totalAmount !== null && bill.totalAmount > bill.paidAmount,
    );
  }
}
