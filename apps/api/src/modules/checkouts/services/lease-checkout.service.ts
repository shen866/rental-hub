import { MeterTransitionKind } from '../../apartments';
import type { LeaseCheckoutPlanDto } from '../../../shared/lease-checkout-plan.dto';
import { datedTermOn } from '../../../common/utils/dated-rates';
import { rentChangesForVersion } from '../../leases/entities/lease.entity';
import { recordInspection, settleInspection } from '../../inspections';
import {
  assertEarlyTerminationReason,
  isEarlyTermination,
  terminationLiabilityEndDate,
  lockEffectiveLease,
  resolveTerminationDate,
  LeaseLifecycleService,
} from '../../leases';
import type { CheckoutPaymentQuoteDto } from '../dto/checkout-payment-quote.dto';
import { settlementCashPermissions } from '../../identity/permissions.constants';
import { ManualSettlementRequiredException } from '../../../shared/manual-settlement-required.exception';
import { KeyDepositsService } from '../../deposit-accounts';
import { BillCategory } from '../../bills/entities/receivable.types';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import {
  businessToday,
  businessDateStart,
  startOfDay,
} from '../../../common/utils/date.util';
import { RoomLifecycleService } from '../../rental-properties';
import {
  Bill,
  BillSource,
  BillStatus,
  requireBillAmount,
} from '../../bills/entities/bill.entity';
import {
  unusedAdvance,
  BillingEngineService,
  PaymentsService,
  SettlementBillService,
} from '../../bills';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease } from '../../leases/entities/lease.entity';
import { SettleCheckoutDto } from '../dto/settle-checkout.dto';
import { Checkout } from '../../inspections/entities/checkout.entity';
import { Settlement, SettlementStatus } from '../entities/settlement.entity';
import {
  buildLiabilityItems,
  buildTerminationResult,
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

  /** 读取交接日的原待收、押金和终表依据，最终金额由试算和结算再次核对。 */
  checkoutBalance(leaseId: string) {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      const plan = this.currentHandover(lease);
      const date = resolveTerminationDate(lease, plan.terminateDate);
      return {
        ...(await this.handoverBalance(leaseId, date, manager)),
        ...(await this.rentSettlement.utilityContext(lease, date, manager)),
      };
    });
  }

  /** 仅办理到期换房时补齐原房账单，尾期水电按交接前一天计费。 */
  prepareTransfer(leaseId: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      const handoverDate = businessToday();
      if (
        !lease.plannedTransferDate ||
        lease.plannedTransferDate > handoverDate
      )
        throw new BadRequestException('请先核对已到期的换房预约');
      this.assertHandoverComplete(lease);
      const date = resolveTerminationDate(
        lease,
        startOfDay(handoverDate).subtract(1, 'day').format('YYYY-MM-DD'),
      );
      await this.generateCheckoutBills(leaseId, date, manager);
      const { water, power } = await this.rentSettlement.utilityContext(
        lease,
        date,
        manager,
      );
      return {
        ...(await this.handoverBalance(leaseId, date, manager)),
        handoverDate,
        water,
        power,
      };
    });
  }

  /** 待收和可结转押金取自同一租约锁内的账单和押金账户。 */
  private async handoverBalance(
    leaseId: string,
    date: Date,
    manager: EntityManager,
  ) {
    const bills = await this.findUnpaidPeriodic(leaseId, manager, date);
    const keys = await this.keyDeposits.snapshot(leaseId, manager);
    return {
      unpaidAmount: addMoney(
        ...this.mergedBillSnapshots(bills).map((b) => b.amount),
      ),
      roomDepositBalance: await this.depositSettlement.roomBalance(
        leaseId,
        manager,
      ),
      keyHolding: keys.holding,
      keyDepositBalance: keys.balance,
    };
  }

  /** 在约定退租日补齐周期账单，返回需要在办理窗口收款的明细。 */
  prepareCheckoutBills(leaseId: string) {
    return this.dataSource.transaction(async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      const plan = this.currentHandover(lease);
      this.assertHandoverComplete(lease);
      const terminateDate = resolveTerminationDate(lease, plan.terminateDate);
      await this.generateCheckoutBills(lease.id, terminateDate, manager);
      return this.findUnpaidPeriodic(leaseId, manager, terminateDate);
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
        const lease = await lockEffectiveLease(leaseId, manager);
        const input = this.plannedSettlement(lease, dto);
        this.assertHandoverComplete(lease);
        const terminateDate = resolveTerminationDate(
          lease,
          input.terminateDate,
        );
        const isEarly = isEarlyTermination(
          terminationLiabilityEndDate(lease, terminateDate),
          terminateDate,
        );
        assertEarlyTerminationReason(isEarly, input.terminationReason);
        await this.generateCheckoutBills(leaseId, terminateDate, manager);
        const unpaid = await this.findUnpaidPeriodic(
          leaseId,
          manager,
          terminateDate,
        );
        const merged = this.mergedBillSnapshots(unpaid);
        const context = await this.createTerminationContext(
          lease,
          input,
          terminateDate,
          isEarly,
          manager,
        );
        const { items, depositResult } = await this.buildSettlementItems(
          context,
          input,
          operatorId,
          manager,
        );
        const mergedAmount = addMoney(...merged.map((b) => b.amount));
        const netAmount = addMoney(mergedAmount, settlementNetAmountOf(items));
        throw new CheckoutPaymentQuote({
          netAmount,
          mergedAmount,
          depositOffsetAmount: Math.max(
            0,
            addMoney(depositResult.refundedAmount, Math.min(netAmount, 0)),
          ),
          items: [
            ...merged.map((b) => ({
              name: '原待收 · ' + b.name + ' · ' + b.ref,
              amount: b.amount,
            })),
            ...items.map((item) => ({
              name: item.name ?? '结算费用',
              amount: item.amount ?? 0,
            })),
          ],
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
    if (dto.handoverToday && dto.expectedNetAmount == null)
      throw new BadRequestException('请先核对当天退房结算金额');
    const result = await this.dataSource.transaction(async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      return this.settleLockedLease(
        lease,
        { ...this.plannedSettlement(lease, dto), ...cashPermissions },
        operatorId,
        manager,
        !!dto.handoverToday,
      );
    });
    if (result instanceof ManualSettlementRequiredException) throw result;
    return result;
  }

  /** 读取原房结算预览，不登记验收、押金或现金流水。 */
  previewTransfer(
    leaseId: string,
    date: string,
    dto: SettleCheckoutDto & {
      roomDepositAmount?: number;
      depositOffsetAmount?: number;
      collectFirst?: boolean;
      finalWaterReading: number;
      finalPowerReading: number;
    },
  ) {
    return this.dataSource.transaction('REPEATABLE READ', async (manager) => {
      const lease = await lockEffectiveLease(leaseId, manager);
      const end = startOfDay(date).toDate();
      const bills = await this.findUnpaidPeriodic(leaseId, manager, end);
      const due = addMoney(
        ...this.mergedBillSnapshots(bills).map((b) => b.amount),
      );
      await this.checkTransferOffset(
        leaseId,
        manager,
        due,
        dto.depositOffsetAmount,
        dto.roomDepositAmount,
        !!dto.collectFirst,
      );
      return this.rentSettlement.previewTransfer(lease, end, manager, dto);
    });
  }

  /** 原房欠费须先收讫，或明确使用足额押金一次抵清，余款转入新房。 */
  private async checkTransferOffset(
    leaseId: string,
    manager: EntityManager,
    due: number,
    offset = 0,
    desired: number | undefined,
    combined: boolean,
  ) {
    if (!due && !offset) return;
    if (
      !combined ||
      offset !== due ||
      desired == null ||
      subMoney(
        await this.depositSettlement.roomBalance(leaseId, manager),
        due,
      ) !== desired
    )
      throw new BadRequestException(
        '请重新核对原房待收，先登记收款或用足额押金抵扣',
      );
  }

  /** 换房在同一租约锁内核对欠费并办理现场结算。 */
  async terminateInTransaction(
    leaseId: string,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ) {
    const lease = await lockEffectiveLease(leaseId, manager);
    if (lease.plannedTransferDate && !dto.moveOutOn)
      throw new BadRequestException('已登记换房，请先办理或取消换房计划');
    if (lease.checkoutPlan)
      throw new BadRequestException('已登记退租，请办理退租结算或取消退租');
    return this.settleLockedLease(lease, dto, operatorId, manager);
  }

  /** 与正式提交一致地带入退租计划，并区分沿用与清空验收字段。 */
  private plannedSettlement(
    lease: Lease,
    dto: SettleCheckoutDto,
  ): LeaseSettlementInput {
    if (
      dto.handoverToday &&
      (dto.handoverToday !== businessToday() || lease.checkoutPlan)
    )
      throw new BadRequestException('日期或退房预约已变化，请重新核对');
    if (!dto.handoverToday && !lease.checkoutPlan)
      throw new BadRequestException('请先发起退租');
    const plan = this.currentHandover(lease, dto.handoverReason);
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
      inspectionNote:
        [
          inspectionNote,
          dto.meterNote && '抄表备注 ' + dto.meterNote,
          ...(
            [
              ['水表', dto.waterTransition],
              ['电表', dto.powerTransition],
            ] as const
          ).map(
            ([label, t]) =>
              t &&
              label +
                (t.kind === MeterTransitionKind.RESET ? '回零' : '换表') +
                ' · 旧表终值 ' +
                t.oldFinalValue +
                ' · 新表底数 ' +
                t.newInitialValue +
                ' · ' +
                t.reason,
          ),
        ]
          .filter(Boolean)
          .join(' · ') || inspectionNote,
    };
  }

  private currentHandover(
    lease: Lease,
    terminationReason?: LeaseCheckoutPlanDto['terminationReason'],
  ): LeaseCheckoutPlanDto {
    if (lease.plannedTransferDate)
      throw new BadRequestException('请先取消换房预约');
    const plan = lease.checkoutPlan ?? {
      terminateDate: businessToday(),
      terminationReason,
    };
    if (startOfDay(plan.terminateDate).isAfter(businessDateStart(), 'day'))
      throw new BadRequestException('尚未到约定退租日，不能办理退租结算');
    return plan;
  }

  /** 现场结算时才生成验收单和结算单，支付及房态变更一并提交。 */
  private async settleLockedLease(
    lease: Lease,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
    mergeSameDayBills = false,
  ) {
    this.assertHandoverComplete(lease);
    const terminateDate = resolveTerminationDate(lease, dto.terminateDate);
    const isEarly = isEarlyTermination(
      terminationLiabilityEndDate(lease, terminateDate),
      terminateDate,
    );
    assertEarlyTerminationReason(isEarly, dto.terminationReason);
    await this.generateCheckoutBills(lease.id, terminateDate, manager);
    const unpaid = await this.findUnpaidPeriodic(
      lease.id,
      manager,
      terminateDate,
    );
    const outstanding = addMoney(
      ...unpaid.map((b) => subMoney(requireBillAmount(b), b.paidAmount)),
    );
    if (dto.moveOutOn && (dto.depositOffsetAmount || !outstanding))
      await this.checkTransferOffset(
        lease.id,
        manager,
        outstanding,
        dto.depositOffsetAmount,
        dto.transferRoomDeposit,
        !!dto.signForCollection,
      );
    if (
      outstanding > 0 &&
      !lease.checkoutPlan &&
      !mergeSameDayBills &&
      !dto.depositOffsetAmount
    )
      return new ManualSettlementRequiredException(
        `仍有周期账单未结清 ¥${outstanding.toFixed(2)}，请先现场收讫`,
      );
    if (outstanding > 0 && dto.expectedNetAmount == null)
      return new ManualSettlementRequiredException(
        `存在原待收账单 ¥${outstanding.toFixed(2)}，请先核对合并结算金额`,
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
        unpaid,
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
    const checkout = await recordInspection(
      manager,
      {
        leaseId: lease.id,
        returnedKeyCount: dto.returnedKeyCount ?? null,
        keyRefundAmount: dto.keyRefundAmount ?? null,
        inspectionNote: dto.inspectionNote ?? null,
        damageDeduction: dto.damageDeduction ?? 0,
        terminateDate,
        finalWaterReading: dto.finalWaterReading ?? null,
        finalPowerReading: dto.finalPowerReading ?? null,
        terminationReason: dto.terminationReason ?? null,
      },
      dto.extraFees,
    );
    return { lease, terminateDate, isEarly, checkout };
  }

  /** 编排退租结算：汇总结算条目 → 生成结算账单 → 保存结算快照 → 推进状态机 */
  private async processLeaseTermination(
    context: TerminationContext,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
    unpaid: Bill[],
  ) {
    const { items, amounts, rentResult, depositResult } =
      await this.buildSettlementItems(context, dto, operatorId, manager);
    const { lease, terminateDate } = context;
    await this.settlementBills.cancelUnusedAdvances(
      lease.id,
      terminateDate,
      context.checkout.id,
      operatorId,
      manager,
    );
    const settlementBill = await this.settlementBills.createSettlementBill(
      { lease, terminateDate, items, unpaid },
      manager,
    );
    // 遗留待抄表周期账单的水电已由尾期水电兜底，置零确认使原账单脱离待抄表。
    await this.settlementBills.supersedePendingUtilityBills(lease.id, manager);
    const mergedBills = this.mergedBillSnapshots(unpaid);
    const collected: CollectedSettlement = {
      rentResult,
      depositResult,
      mergedBills,
      settlementBillIds: settlementBill?.billIds ?? [],
      settlementNetAmount: addMoney(
        settlementNetAmountOf(items),
        ...mergedBills.map((b) => b.amount),
      ),
      unpaidPeriodicAmount: 0,
    };
    if (
      !dto.signForCollection &&
      mergedBills.length &&
      collected.settlementNetAmount === dto.expectedNetAmount &&
      (dto.paymentAmount ?? 0) > Math.max(0, collected.settlementNetAmount)
    )
      throw new ManualSettlementRequiredException(
        '合并结算只登记本次净收款，请重新核对',
      );
    const originalIds = [
      ...mergedBills.map((b) => b.billId),
      ...collected.settlementBillIds,
    ];
    if (!dto.signForCollection)
      await this.settleCashMovement(
        context.lease.id,
        {
          settlementNetAmount: collected.settlementNetAmount,
          settlementBillIds: originalIds,
        },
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
    if (dto.signForCollection) {
      const successor = await dto.signForCollection();
      const initial = await this.settlementBills.offsetTransfer(
        manager,
        originalIds,
        successor,
      );
      await this.collectTransfer(
        manager,
        dto,
        operatorId,
        lease.id,
        successor,
        originalIds,
        initial,
      );
    }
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
      depositAmount: datedTermOn(
        terminateDate,
        'depositAmount',
        lease.depositAmount,
        rentChangesForVersion(lease),
      ),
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
        liabilityEndDate: terminationLiabilityEndDate(
          context.lease,
          context.terminateDate,
        ),
        tenantPenaltyAmount: amounts.tenantPenaltyAmount,
        landlordCompensationAmount: amounts.landlordCompensationAmount,
        rentSettlementMode: rentResult.rentSettlementMode,
        dailyRent: rentResult.dailyRent,
        dailyRentStartDate: rentResult.dailyRentStartDate,
        dailyRentDays: rentResult.dailyRentDays,
        rentAdjustmentAmount: rentResult.rentAdjustmentAmount,
        settlementNetAmount: collected.settlementNetAmount,
        mergedBills: collected.mergedBills,
        unpaidAmount: collected.unpaidPeriodicAmount,
        utilityAmount: rentResult.utilityAmount,
        damageAmount: dto.damageDeduction ?? 0,
        depositAppliedAmount: 0,
        depositReturnedAmount: collected.depositResult.refundedAmount,
        outstandingAmount: collected.mergedBills.length
          ? 0
          : addMoney(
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
    await settleInspection(
      manager,
      checkout.id,
      '验收单状态已变化，不能重复完成结算',
    );
    if (settlementBillIds.length) {
      await manager.query(
        `INSERT INTO checkout_settlement_bills ("checkoutId","billId",position)
        SELECT $1, id, position FROM unnest($2::uuid[]) WITH ORDINALITY b(id,position)`,
        [checkout.id, settlementBillIds],
      );
    }
    await this.roomLifecycle.releaseRoom(manager, lease.roomId);
    const early = isEarlyTermination(
      terminationLiabilityEndDate(lease, checkout.terminateDate ?? undefined),
      checkout.terminateDate ?? startOfDay(businessDateStart()).toDate(),
    );
    await this.leaseLifecycle.completeTermination(
      manager,
      lease.id,
      !!lease.endDate && !early,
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

  /** 先抵扣再按各合同实际余额分配一次现场收款。 */
  private async collectTransfer(
    manager: EntityManager,
    dto: LeaseSettlementInput,
    operatorId: string,
    original: string,
    successor: string,
    oldIds: string[],
    initial: string[],
  ) {
    const groups = [
      { id: original, ids: oldIds },
      { id: successor, ids: initial },
    ];
    const amounts: number[] = [];
    for (const group of groups) {
      let amount = 0;
      for (const id of group.ids) {
        const bill = await manager.findOneByOrFail(Bill, { id });
        amount = addMoney(amount, requireBillAmount(bill), -bill.paidAmount);
      }
      amounts.push(amount);
    }
    const net = addMoney(...amounts);
    if (
      dto.expectedNetAmount !== net ||
      (dto.paymentAmount ?? 0) !== Math.max(0, net)
    )
      throw new SettlementQuoteChangedException('合并收退金额变化，请重新核对');
    for (const [i, group] of groups.entries()) {
      await this.settleCashMovement(
        group.id,
        { settlementBillIds: group.ids, settlementNetAmount: amounts[i] },
        {
          ...dto,
          expectedNetAmount: amounts[i],
          paymentAmount: Math.max(0, amounts[i]),
        },
        operatorId,
        manager,
      );
    }
  }
  /** 本次轧差净额必须当场收讫或退付，随后账单须处于已结清状态。 */
  private async settleCashMovement(
    leaseId: string,
    collected: Pick<
      CollectedSettlement,
      'settlementBillIds' | 'settlementNetAmount'
    >,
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
    if (net < 0)
      await this.payments.refundSettlement(
        manager,
        leaseId,
        collected.settlementBillIds,
        operatorId,
        -net,
        dto.refundMethod!,
      );
    for (const billId of collected.settlementBillIds) {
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

  /** 原账单只记录本次待收，不重复出账，也不改动既有收款凭据。 */
  private mergedBillSnapshots(bills: Bill[]) {
    return bills.map((bill) => ({
      billId: bill.id,
      ref: bill.ref,
      name: bill.name,
      amount: subMoney(requireBillAmount(bill), bill.paidAmount),
      previousOffset: bill.settlementOffsetAmount,
      previousLock: bill.amountLockedAt?.toISOString() ?? null,
    }));
  }

  /** 结算拦截和窗口明细共用同一组有待收余额的账单。 */
  private async findUnpaidPeriodic(
    leaseId: string,
    manager: EntityManager,
    terminateDate: Date,
  ) {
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
          BillSource.WORK_ORDER,
        ]),
        status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
      },
    });
    return bills.filter(
      (bill) =>
        !unusedAdvance(bill, terminateDate) &&
        bill.totalAmount !== null &&
        bill.totalAmount > bill.paidAmount,
    );
  }
}
