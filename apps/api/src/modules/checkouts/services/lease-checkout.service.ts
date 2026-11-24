import { CheckoutInputRequired } from '../../../shared/checkout-input-required';
import { KeyDepositsService } from '../../leases';
import { LeaseChargesService } from '../../bills';
import { BillCategory } from '../../bills/entities/receivable.types';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { businessDateStart, startOfDay } from '../../../common/utils/date.util';
import { RoomLifecycleService } from '../../apartments';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { PaymentsService, SettlementBillService } from '../../bills';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Lease, LeaseStatus } from '../../leases/entities/lease.entity';
import { LeaseLifecycleService } from '../../leases';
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
    private readonly settlementBills: SettlementBillService,
    private readonly payments: PaymentsService,
    private readonly roomLifecycle: RoomLifecycleService,
    private readonly leaseLifecycle: LeaseLifecycleService,
    private readonly outbox: OutboxPublisher,
    private readonly keyDeposits: KeyDepositsService,
    private readonly leaseCharges: LeaseChargesService,
  ) {}

  /**
   * 租客侧退租（两阶段流程）：
   * - initiateOnly=true：只发起退租——租约进入 TERMINATING（退租中：停止自动出账，
   *   由退租流程接管）并生成「待结算」验收单；结算完成后租约才终止、房间才释放；
   * - 缺省：兼容一次性退租编排（验收 → 清算 → 释放同事务完成）。
   */
  async terminateLease(
    leaseId: string,
    dto: TerminateLeaseDto & { deferDepositRefund?: boolean },
    operatorId: string,
  ): Promise<TerminateLeaseResultDto | InitiateTerminationResultDto> {
    const result = await this.dataSource.transaction((manager) =>
      this.terminateInTransaction(leaseId, dto, operatorId, manager),
    );
    if (result instanceof CheckoutInputRequired) throw result;
    return result;
  }

  /** 欠费时仅提交补出的应收，由最外层事务提交后再提示经办人收款。 */
  async terminateInTransaction(
    leaseId: string,
    dto: TerminateLeaseDto & { deferDepositRefund?: boolean },
    operatorId: string,
    manager: EntityManager,
  ) {
    const terms = await this.loadTerminationTerms(leaseId, dto, manager);
    const unpaid = await this.prepareCheckoutCharges(
      terms.lease,
      terms.terminateDate,
      manager,
    );
    if (!dto.initiateOnly && unpaid) return unpaid;
    const checkout = await this.createInspection(
      leaseId,
      dto,
      terms.terminateDate,
      manager,
    );
    const context = { ...terms, checkout };
    if (dto.initiateOnly) {
      // 房间保持占用（退租完成时才释放）；仅租约状态进入退租中
      await this.leaseLifecycle.startTermination(manager, context.lease.id);
      return {
        leaseId: context.lease.id,
        checkoutId: context.checkout.id,
        isEarly: context.isEarly,
        signedEndDate:
          context.lease.signedEndDate ??
          context.lease.originalEndDate ??
          context.lease.endDate,
        liabilityEndDate: terminationLiabilityEndDate(context.lease),
        terminationReason: dto.terminationReason ?? null,
      };
    }
    return this.processLeaseTermination(context, dto, operatorId, manager);
  }

  /**
   * 办理退租结算（退房结算页提交）：录入定损/终表读数/租金结算方式/押金退付方式，
   * 生成轧差结算账单与结算单快照，验收单推进为已结算；
   * 待结算任务期间房间保持在租，结算完成时在同一事务内终止租约并释放房间。
   */
  async settleCheckout(
    checkoutId: string,
    operatorId: string,
    dto: SettleCheckoutDto,
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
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
        checkout.terminateDate ?? startOfDay(businessDateStart()).toDate();
      const isEarly = isEarlyTermination(
        terminationLiabilityEndDate(lease),
        terminateDate,
      );

      const unpaid = await this.prepareCheckoutCharges(
        lease,
        terminateDate,
        manager,
      );
      if (unpaid) return unpaid;

      // 结算时录入验收与终表事实（发起退租时只记录日期与发起方式）
      await manager.getRepository(Checkout).update(checkoutId, {
        extraFees: dto.extraFees ?? [],
        returnedKeyCount: dto.returnedKeyCount ?? null,
        keyRefundAmount: dto.keyRefundAmount ?? null,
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
      await this.settleCashMovement(collected, input, operatorId, manager);
      const settlement = await this.saveSettlementSnapshot(
        { context, dto: input, amounts, collected },
        manager,
      );
      await this.finalizeTermination(
        lease,
        checkout,
        collected.settlementBillIds,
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
    if (result instanceof CheckoutInputRequired) throw result;
    return result;
  }

  /** 锁定并校验租约，解析退租日与提前退租标记 */
  private async loadTerminationTerms(
    leaseId: string,
    dto: TerminateLeaseDto,
    manager: EntityManager,
  ) {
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
      lease.status !== LeaseStatus.RENEWING &&
      lease.status !== LeaseStatus.EXPIRED
    ) {
      throw new BadRequestException('仅生效租约可以退租');
    }
    // 同一租约已有待结算任务时，须先完成或作废现有任务。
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
      : startOfDay(businessDateStart()).toDate();
    const isEarly = isEarlyTermination(
      terminationLiabilityEndDate(lease),
      terminateDate,
    );
    assertEarlyTerminationReason(isEarly, dto.terminationReason);

    return { lease, terminateDate, isEarly };
  }

  /** 在应收核对后建立验收单，欠费时保留租约原状态。 */
  private createInspection(
    leaseId: string,
    dto: TerminateLeaseDto,
    terminateDate: Date,
    manager: EntityManager,
  ) {
    return manager.getRepository(Checkout).save(
      manager.getRepository(Checkout).create({
        leaseId,
        status: CheckoutStatus.INSPECTED,
        extraFees: dto.extraFees ?? [],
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
    await this.settleCashMovement(collected, dto, operatorId, manager);
    await this.leaseLifecycle.startTermination(manager, context.lease.id);
    const settlement = await this.saveSettlementSnapshot(
      { context, dto, amounts, collected },
      manager,
    );
    await this.finalizeTermination(
      context.lease,
      context.checkout,
      collected.settlementBillIds,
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
      dto.deferDepositRefund,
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
    const settlementBill = await this.settlementBills.createSettlementBill(
      { lease, terminateDate, items },
      manager,
    );
    // 遗留待抄表周期账单的水电已由尾期水电兜底，置 0 额确认使账单脱离待抄表
    await this.settlementBills.supersedePendingUtilityBills(lease.id, manager);
    return {
      rentResult,
      depositResult,
      settlementBillIds: settlementBill?.billIds ?? [],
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
  ) {
    const updated = await manager.getRepository(Checkout).update(
      { id: checkout.id, status: CheckoutStatus.INSPECTED },
      {
        status: CheckoutStatus.SETTLED,
        settlementBillIds,
      },
    );
    if (!updated.affected) {
      throw new BadRequestException('验收单状态已变化，不能重复完成结算');
    }
    await this.roomLifecycle.releaseRoom(manager, lease.roomId);
    const early = isEarlyTermination(
      terminationLiabilityEndDate(lease),
      checkout.terminateDate ?? startOfDay(businessDateStart()).toDate(),
    );
    await this.leaseLifecycle.completeTermination(manager, lease.id, early);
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

  /** 补齐截至退租日的服务费；返回待收金额提示，以便先提交应收再提示收款。 */
  private async prepareCheckoutCharges(
    lease: Lease,
    date: Date,
    manager: EntityManager,
  ) {
    await this.leaseCharges.generate(lease, manager, date, {
      forCheckout: true,
    });
    const outstanding = await this.sumUnpaidPeriodic(lease.id, manager);
    if (outstanding > 0)
      return new CheckoutInputRequired(
        `仍有周期账单未结清 ¥${outstanding.toFixed(2)}，请先现场收讫`,
      );
    return null;
  }

  /** 本次轧差净额必须当场收讫或退付，随后账单须处于已结清状态。 */
  private async settleCashMovement(
    collected: CollectedSettlement,
    dto: LeaseSettlementInput,
    operatorId: string,
    manager: EntityManager,
  ): Promise<void> {
    const net = collected.settlementNetAmount;
    if (net > 0 && (!dto.paymentMethod || dto.paymentAmount !== net))
      throw new CheckoutInputRequired(
        `本次结算须现场补收 ¥${net.toFixed(2)} 并登记收款方式`,
      );
    if (net < 0 && !dto.refundMethod)
      throw new CheckoutInputRequired('本次结算存在净退付，请登记退付方式');
    for (const billId of collected.settlementBillIds) {
      const bill = await manager
        .getRepository(Bill)
        .findOneByOrFail({ id: billId });
      const remaining = subMoney(bill.totalAmount, bill.paidAmount);
      if (remaining > 0)
        await this.payments.recordBillPayment(
          billId,
          operatorId,
          {
            amount: remaining,
            method: dto.paymentMethod!,
            note: '退租现场结清',
          },
          manager,
        );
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

  /** 汇总退租前周期账单的未收余额。 */
  private async sumUnpaidPeriodic(
    leaseId: string,
    manager: EntityManager,
  ): Promise<number> {
    const bills = await manager.getRepository(Bill).find({
      where: {
        leaseId,
        // 首期的押金应收由押金结算单独收敛。
        category: Not(BillCategory.DEPOSIT),
        source: In([BillSource.INITIAL, BillSource.PERIODIC, BillSource.EXTRA]),
        status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
      },
    });
    return addMoney(
      ...bills.map((bill) =>
        Math.max(0, subMoney(bill.totalAmount, bill.paidAmount)),
      ),
    );
  }
}
