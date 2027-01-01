import {
  lockLeaseRow,
  isImportedLeaseManaged,
  LeaseLifecycleService,
} from '../../leases';
import { BillCategory } from '../entities/receivable.types';
import {
  collectibleAmount,
  recoverableAmount,
  isAmountConfirmed,
} from '../utils/bill-amounts';
import { compareReceivables } from '../utils/receivable-order';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BillRefund } from '../entities/bill-refund.entity';
import { recordBillAudit } from '../utils/bill-audit';
import {
  And,
  DataSource,
  EntityManager,
  Raw,
  In,
  LessThan,
  MoreThanOrEqual,
} from 'typeorm';
import type { ListPaymentsQueryDto } from '../dto/list-payments-query.dto';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { resolvePagination } from '../../../common/utils/paginate';
import { operatingReceiptEntriesSql } from '../utils/operating-receipts';
import { startOfMonth } from '../../../common/utils/date.util';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { allocatePayment } from './allocation';
import {
  DepositStatus,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';

import { DepositService } from '../../deposit-accounts';
import { hidePasswordHash } from '../../identity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';
import { BillStatement } from '../entities/bill-statement.entity';
import { PaymentAllocation } from '../entities/payment-allocation.entity';
import { PaymentRefund } from '../entities/payment-refund.entity';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

/** 收款入参 */
export type RecordPaymentInput = {
  requestId?: string;
  transactionId?: string;
  amount: number;
  method: PaymentMethod;
  note?: string;
  paidAt?: Date | string;
};

type PaymentReplayScope = {
  statementIds?: string[];
  billId?: string;
  leaseId?: string;
  paymentId?: string;
  refund?: boolean;
  purpose?: 'statement-recovery';
};

/** 校验指定费用的收款状态与实收金额；多付实收保留为未分配金额，不增加账单已收。 */
export const assertBillPaymentAllowed = (
  bill: {
    status: BillStatus;
    totalAmount: number | null;
    paidAmount: number;
    confirmedAmount?: number | null;
  },
  amount: number,
): void => {
  if (
    bill.status === BillStatus.REFUND_PENDING ||
    bill.status === BillStatus.PAID ||
    bill.status === BillStatus.VOID
  )
    throw new BadRequestException('该账单已结清或作废，不能继续收款');
  if (bill.status === BillStatus.WRITTEN_OFF)
    throw new BadRequestException('已核销费用请在所属账单登记追缴');
  if (bill.status === BillStatus.UNVERIFIED)
    throw new BadRequestException('历史已收尚未核实，请先核实期初金额');
  if (bill.totalAmount === null)
    throw new BadRequestException('费用金额尚未确认');
  if (bill.totalAmount < 0)
    throw new BadRequestException('该账单为退付单，不能收款，请登记退付');
  if (amount <= 0) throw new BadRequestException('收款金额必须大于 0');
};

/**
 * 校验流水是否可冲正：仅正向收款流水可冲正，且同一笔只能冲正一次。
 * 退付与红冲流水本身已是负向事实，再冲正语义不成立。
 */
export const assertPaymentReversible = (
  payment: Pick<Payment, 'amount' | 'reversedAt'>,
): void => {
  if (payment.amount <= 0)
    throw new BadRequestException(
      '仅正向收款流水可冲正，退付与冲正流水不可再冲正',
    );
  if (payment.reversedAt)
    throw new BadRequestException('该收款流水已冲正，不能重复冲正');
};

/** 收款服务：账单收款、租约级分摊收款、账单总额回写 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly leaseLifecycle: LeaseLifecycleService,
    private readonly outbox: OutboxPublisher,
  ) {}

  /** 按上海自然月汇总经营净实收，押金收退按核销明细剔除。 */
  async monthSummary(period: string) {
    const start = startOfMonth(period).subtract(8, 'hour');
    const end = startOfMonth(period).add(1, 'month').subtract(8, 'hour');
    const [row] = await this.dataSource.query<Array<{ amount: string }>>(
      `SELECT COALESCE(SUM(cash.amount), 0) AS amount
       FROM (${operatingReceiptEntriesSql}) cash
       WHERE cash."occurredAt" >= $1 AND cash."occurredAt" < $2`,
      [start.toDate(), end.toDate()],
    );
    return { amount: Number(row.amount) };
  }

  /** 收款记录列表（按收款时间倒序，可按公寓、方式与收款时间范围筛选；含账单/租约/房间/租客与操作人；操作人敏感字段不下发） */
  async list({
    paymentId,
    requestId,
    apartmentId,
    method,
    paidFrom,
    paidTo,
    page,
    pageSize,
  }: ListPaymentsQueryDto): Promise<
    PaginatedResult<Payment & { refunds: PaymentRefund[] }>
  > {
    const { skip, take } = resolvePagination(page, pageSize);
    const where = this.paymentFilters({
      apartmentId,
      method,
      paidFrom,
      paidTo,
    });
    // 分摊是一对多，先按流水主键分页，避免全量展开分摊再排序去重。
    const filtered = this.payments()
      .createQueryBuilder('payment')
      .setFindOptions({
        where: {
          ...where,
          ...(requestId ? { requestId } : {}),
          ...(paymentId ? { id: paymentId } : {}),
        },
      });
    const [total, rows] = await Promise.all([
      filtered.clone().getCount(),
      filtered
        .select('payment.id', 'id')
        .orderBy('payment.paidAt', 'DESC')
        .addOrderBy('payment.id', 'DESC')
        .offset(skip)
        .limit(take)
        .getRawMany<{ id: string }>(),
    ]);
    if (!rows.length) return { items: [], total };
    const items = await this.payments().find({
      where: { id: In(rows.map((row) => row.id)) },
      relations: {
        primaryBills: true,
        allocations: { bill: true },
        lease: { room: { apartment: true }, tenant: true },
        recordedBy: true,
      },
      order: { paidAt: 'DESC', id: 'DESC' },
    });
    for (const payment of items) {
      payment.bill = payment.primaryBills?.[0] ?? null;
      delete payment.primaryBills;
      hidePasswordHash(payment.recordedBy);
    }
    const refunds = await this.dataSource.getRepository(PaymentRefund).find({
      where: { paymentId: In(items.map((p) => p.id)) },
      order: { refundedAt: 'DESC', id: 'DESC' },
    });
    const byPayment = new Map<string, PaymentRefund[]>();
    for (const refund of refunds) {
      const rows = byPayment.get(refund.paymentId) ?? [];
      rows.push(refund);
      byPayment.set(refund.paymentId, rows);
    }
    return {
      items: items.map((p) =>
        Object.assign(p, { refunds: byPayment.get(p.id) ?? [] }),
      ),
      total,
    };
  }

  /** 按核销明细回写账单已收与状态，并联动关联押金；未分配收款不计入账单。 */
  async refreshBillTotals(
    billId: string,
    manager?: EntityManager,
  ): Promise<void> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.refreshBillTotals(billId, transaction),
      );
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { allocations: { payment: true } },
    });
    if (!bill) return;

    const totalAmount = bill.totalAmount;
    const paymentFacts = bill.allocations ?? bill.payments ?? [];
    const cashPaidAmount = addMoney(
      bill.openingPaidAmount ?? 0,
      ...paymentFacts.map((fact) => fact.amount),
    );
    const netPaidAmount = addMoney(
      bill.settlementOffsetAmount ?? 0,
      bill.openingPaidAmount ?? 0,
      ...paymentFacts.map((fact) => addMoney(fact.amount, fact.discountAmount)),
    );
    const confirmedAmount = isAmountConfirmed(bill) ? totalAmount : null;
    const pending = totalAmount === null || !isAmountConfirmed(bill);
    const frozen = [
      BillStatus.VOID,
      BillStatus.UNVERIFIED,
      BillStatus.WRITTEN_OFF,
    ].includes(bill.status);
    const status = frozen
      ? bill.status
      : pending
        ? BillStatus.PENDING
        : netPaidAmount > totalAmount
          ? totalAmount < 0 && !bill.adjustmentType
            ? BillStatus.UNPAID
            : BillStatus.REFUND_PENDING
          : netPaidAmount === totalAmount
            ? BillStatus.PAID
            : netPaidAmount !== 0
              ? BillStatus.PARTIAL
              : BillStatus.UNPAID;

    await this.bills(manager).update(bill.id, {
      totalAmount,
      confirmedAmount,
      paidAmount: netPaidAmount,
      amountLockedAt:
        bill.amountLockedAt ??
        (status === BillStatus.PAID || bill.status === BillStatus.PAID
          ? new Date()
          : null),
      status,
    });

    if (bill.source !== BillSource.DEPOSIT) {
      const refundRepo = (manager ?? this.dataSource).getRepository(BillRefund);
      const pendingRefund = await refundRepo.findOneBy({ billId });
      const remainingAmount =
        status === BillStatus.REFUND_PENDING && totalAmount !== null
          ? subMoney(netPaidAmount, totalAmount)
          : 0;
      if (pendingRefund)
        await refundRepo.update(pendingRefund.id, { remainingAmount });
      else if (remainingAmount > 0)
        await refundRepo.save({ billId, remainingAmount, auditId: null });
    }

    const depositBillId =
      bill.category === BillCategory.DEPOSIT
        ? (bill.adjustsBillId ?? bill.id)
        : bill.id;
    const deposits = await this.depositService.listByBillId(
      depositBillId,
      manager,
    );
    const activeDeposits = deposits.filter((deposit) =>
      [
        DepositStatus.UNPAID,
        DepositStatus.PARTIAL,
        DepositStatus.PAID,
      ].includes(deposit.status),
    );
    if (activeDeposits.length > 0) {
      const lastPayment = bill.allocations
        ? [...bill.allocations].sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          )[0]?.payment
        : [...(bill.payments ?? [])].sort(
            (a, b) =>
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
          )[0];
      for (const deposit of activeDeposits) {
        const share =
          bill.category === BillCategory.DEPOSIT &&
          bill.depositType === DepositType.ROOM
            ? await this.contractDepositCash(
                depositBillId,
                bill,
                cashPaidAmount,
                manager,
              )
            : Math.min(Math.max(0, cashPaidAmount), deposit.amount);
        await this.depositService.syncChargeFromBill(
          deposit.id,
          share,
          manager,
          lastPayment?.recordedById ?? null,
          lastPayment?.id ?? null,
        );
      }
    }

    if (status === BillStatus.PAID && bill.source === BillSource.INITIAL)
      await this.leaseLifecycle.activateAfterInitialPayment(
        manager,
        bill.leaseId,
      );
  }

  /** 复用收款可见性检查，不展开用户资料。 */
  async listRefunds(paymentId: string) {
    const visible = await this.payments().existsBy({
      ...this.paymentFilters({}),
      id: paymentId,
    });
    if (!visible) throw new NotFoundException('收款流水不存在');
    return this.dataSource.getRepository(PaymentRefund).find({
      where: { paymentId },
      order: { refundedAt: 'DESC', id: 'DESC' },
    });
  }

  /** 追缴按整单核对剩余核销损失，到账款分配到该单的费用。 */
  async recoverStatement(
    id: string,
    userId: string,
    input: RecordPaymentInput,
  ) {
    const statement = await this.dataSource
      .getRepository(BillStatement)
      .findOneBy({ id });
    if (!statement) throw new NotFoundException('账单不存在');
    const [payment] = await this.recordLeasePayment(
      statement.leaseId,
      userId,
      { ...input, statementIds: [id] },
      undefined,
      [],
      'statement-recovery',
    );
    return payment;
  }

  /** 整笔冲正原收款及其全部核销；原实收金额不改写，已退款收款须先纠正退款。 */
  async reversePayment(
    paymentId: string,
    userId: string,
    note: string,
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const target = await this.payments(manager).findOne({
        where: { id: paymentId },
      });
      if (!target) throw new NotFoundException('收款流水不存在');
      await this.lockLease(target.leaseId, manager);
      const payment = await this.payments(manager).findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) throw new NotFoundException('收款流水不存在');
      assertPaymentReversible(payment);
      if (await this.refunds(manager).existsBy({ paymentId }))
        throw new BadRequestException('该收款已登记实际退款，请先处理退款记录');
      const allocations = await this.allocations(manager).find({
        where: { paymentId },
        order: { createdAt: 'ASC', id: 'ASC' },
      });
      for (const allocation of allocations)
        await this.depositService.assertReversibleByBill(
          await this.depositOriginalId(allocation.billId, manager),
          manager,
        );

      const reversal = await this.payments(manager).save(
        this.payments(manager).create({
          leaseId: payment.leaseId,
          recordedById: userId,
          amount: -payment.amount,
          discountAmount: -payment.discountAmount,
          unallocatedAmount: -(payment.unallocatedAmount ?? 0),
          method: payment.method,
          paidAt: new Date(),
          note: `收款冲正：${note}`,
          reversalOfId: payment.id,
        }),
      );
      await this.linkPrimaryBill(manager, reversal, payment.billId ?? null);
      for (const allocation of allocations) {
        await this.allocations(manager).save(
          this.allocations(manager).create({
            paymentId: reversal.id,
            billId: allocation.billId,
            amount: -allocation.amount,
            discountAmount: -allocation.discountAmount,
          }),
        );
      }
      await this.payments(manager).update(payment.id, {
        reversedAt: new Date(),
        reversedById: userId,
      });
      const billIds = [...new Set(allocations.map((item) => item.billId))];
      for (const billId of billIds)
        await this.refreshBillTotals(billId, manager);
      for (const billId of billIds.length > 0 ? billIds : [null]) {
        await this.outbox.record(
          {
            eventType: DomainEventType.PaymentReversed,
            aggregateType: AggregateType.Payment,
            aggregateId: reversal.id,
            payload: { paymentId: reversal.id, billId },
          },
          manager,
        );
      }
      return reversal;
    });
  }

  /** 登记原收款退款：优先退未分配余额，其余以负向核销回滚账单，原收款不删除不改额。 */
  async recordPaymentRefund(
    paymentId: string,
    userId: string,
    input: { amount: number; method: PaymentMethod; requestId?: string },
  ): Promise<PaymentRefund> {
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    const scope = { paymentId, refund: true };
    try {
      return await this.dataSource.transaction(async (manager) => {
        const target = await this.payments(manager).findOne({
          where: { id: paymentId },
        });
        if (!target) throw new NotFoundException('收款流水不存在');
        await this.lockLease(target.leaseId, manager);
        await this.assertRequestDefinition(
          request.requestId,
          request,
          scope,
          manager,
        );
        const existing = await this.refunds(manager).findOne({
          where: { requestId: request.requestId },
        });
        if (existing) {
          if (
            existing.paymentId !== paymentId ||
            existing.amount !== roundMoney(request.amount) ||
            existing.method !== request.method
          )
            throw new ConflictException('同一 requestId 不能用于不同退款请求');
          return existing;
        }
        await this.claimRequest(request.requestId, request, scope, manager);
        const payment = await this.payments(manager).findOne({
          where: { id: paymentId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!payment) throw new NotFoundException('收款流水不存在');
        if (payment.amount <= 0 || payment.reversedAt)
          throw new BadRequestException('仅未冲正的正向收款可以退款');
        const amount = roundMoney(request.amount);
        const [allocations, refunds] = await Promise.all([
          this.refundAllocations(payment, manager),
          this.refunds(manager).find({ where: { paymentId } }),
        ]);
        const refunded = addMoney(...refunds.map((refund) => refund.amount));
        const available = subMoney(payment.amount, refunded);
        if (amount <= 0 || amount > available)
          throw new BadRequestException(
            `退款金额不能超过可退金额 ¥${available.toFixed(2)}`,
          );
        const involvedBillIds = [
          ...new Set(allocations.map((allocation) => allocation.billId)),
        ];
        for (const billId of involvedBillIds)
          await this.depositService.assertReversibleByBill(
            await this.depositOriginalId(billId, manager),
            manager,
          );

        const grossAllocated = addMoney(
          ...allocations
            .filter((allocation) => allocation.amount > 0)
            .map((allocation) => allocation.amount),
        );
        const allocatedRefunded = addMoney(
          ...allocations
            .filter((allocation) => allocation.refundId)
            .map((allocation) => -allocation.amount),
        );
        const unallocatedRefunded = subMoney(refunded, allocatedRefunded);
        const currentUnallocated = subMoney(
          subMoney(payment.amount, grossAllocated),
          unallocatedRefunded,
        );
        const unallocatedRefund = roundMoney(
          Math.min(amount, Math.max(0, currentUnallocated)),
        );
        let allocatedRefund = subMoney(amount, unallocatedRefund);
        const refund = await this.refunds(manager).save(
          this.refunds(manager).create({
            paymentId,
            requestId: request.requestId,
            recordedById: userId,
            amount,
            method: request.method,
            refundedAt: new Date(),
            note: '原收款退款',
          }),
        );

        const netByBill = new Map<string, number>();
        for (const allocation of allocations)
          netByBill.set(
            allocation.billId,
            addMoney(netByBill.get(allocation.billId) ?? 0, allocation.amount),
          );
        const affectedBillIds: string[] = [];
        for (const [billId, netAllocated] of [...netByBill].reverse()) {
          if (allocatedRefund <= 0) break;
          const reversalAmount = roundMoney(
            Math.min(allocatedRefund, Math.max(0, netAllocated)),
          );
          if (reversalAmount <= 0) continue;
          await this.allocations(manager).save(
            this.allocations(manager).create({
              paymentId,
              billId,
              refundId: refund.id,
              amount: -reversalAmount,
              discountAmount: 0,
            }),
          );
          affectedBillIds.push(billId);
          allocatedRefund = subMoney(allocatedRefund, reversalAmount);
        }
        if (allocatedRefund > 0)
          throw new BadRequestException('退款金额超过原收款已核销余额');
        await this.payments(manager).update(paymentId, {
          unallocatedAmount: subMoney(currentUnallocated, unallocatedRefund),
        });
        for (const billId of affectedBillIds)
          await this.refreshBillTotals(billId, manager);
        const eventBillIds = [
          ...affectedBillIds,
          ...(unallocatedRefund > 0 ? [null] : []),
        ];
        for (const billId of eventBillIds) {
          await this.outbox.record(
            {
              eventType: DomainEventType.PaymentRefunded,
              aggregateType: AggregateType.Payment,
              aggregateId: paymentId,
              payload: { paymentId, refundId: refund.id, billId },
            },
            manager,
          );
        }
        return refund;
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const existing = await this.refunds().findOne({
        where: { requestId: request.requestId },
      });
      if (
        !existing ||
        existing.paymentId !== paymentId ||
        existing.amount !== roundMoney(request.amount) ||
        existing.method !== request.method
      )
        throw new ConflictException('同一 requestId 不能用于不同退款请求');
      return existing;
    }
  }

  /** 退租结算净退付的旧接口；普通收款退款使用 recordPaymentRefund。 */
  async recordRefund(
    billId: string,
    userId: string,
    input: { amount: number; method: PaymentMethod; requestId?: string },
    manager?: EntityManager,
  ): Promise<Payment> {
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    if (!manager) {
      try {
        return await this.dataSource.transaction((transaction) =>
          this.recordRefund(billId, userId, request, transaction),
        );
      } catch (error) {
        if (!this.isUniqueViolation(error)) throw error;
        const replay = await this.replayRequest(request.requestId, request, {
          billId,
          refund: true,
        });
        if (!replay)
          throw new ConflictException('同一 requestId 不能用于不同退款请求');
        return replay[0];
      }
    }
    {
      const target = await this.bills(manager).findOne({
        where: { id: billId },
      });
      if (!target) throw new NotFoundException('账单不存在');
      await this.lockLease(target.leaseId, manager);
      const replay = await this.replayRequest(
        request.requestId,
        request,
        { billId, refund: true },
        manager,
      );
      if (replay) return replay[0];
      await this.claimRequest(
        request.requestId,
        request,
        { billId, refund: true },
        manager,
      );
      const bill = await this.bills(manager).findOne({
        where: { id: billId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!bill) throw new NotFoundException('账单不存在');
      const refund = await manager
        .getRepository(BillRefund)
        .findOneBy({ billId });

      if (
        ![BillSource.SETTLEMENT, BillSource.EXTRA].includes(bill.source) ||
        bill.totalAmount === null ||
        bill.totalAmount >= 0
      ) {
        throw new BadRequestException(
          '仅结算或合同外费用的净退付账单可登记退付',
        );
      }
      if (
        bill.status === BillStatus.VOID ||
        bill.status === BillStatus.WRITTEN_OFF
      ) {
        throw new BadRequestException('账单已作废或核销，不能登记退付');
      }
      const available = roundMoney(subMoney(bill.paidAmount, bill.totalAmount));
      const amount = roundMoney(request.amount);
      if (amount <= 0 || amount > available)
        throw new BadRequestException(
          `退付金额不能超过可退付金额 ¥${available.toFixed(2)}`,
        );
      return this.postRefund(
        manager,
        userId,
        request,
        [{ bill, amount }],
        refund?.id,
      );
    }
  }

  /** 调用方已锁租约。一次退房只记一笔现金退付，逐项核销剩余的负向费用。 */
  async refundSettlement(
    manager: EntityManager,
    leaseId: string,
    billIds: string[],
    userId: string,
    amount: number,
    method: PaymentMethod,
  ) {
    const bills = await this.bills(manager).find({
      where: { id: In(billIds), leaseId, source: BillSource.SETTLEMENT },
      lock: { mode: 'pessimistic_write' },
      order: { id: 'ASC' },
    });
    const parts = bills.flatMap((bill) => {
      if (
        bill.totalAmount === null ||
        bill.totalAmount >= 0 ||
        bill.status === BillStatus.VOID ||
        bill.status === BillStatus.WRITTEN_OFF
      )
        return [];
      const remaining = subMoney(bill.paidAmount, bill.totalAmount);
      return remaining > 0 ? [{ bill, amount: remaining }] : [];
    });
    if (
      !parts.length ||
      addMoney(...parts.map((part) => part.amount)) !== amount
    )
      throw new BadRequestException('退付明细已变化，请重新试算');
    const request = { requestId: randomUUID(), amount, method };
    await this.claimRequest(
      request.requestId,
      request,
      { billId: parts[0].bill.id, refund: true },
      manager,
    );
    return this.postRefund(manager, userId, request, parts);
  }

  /** 租约级收款：一笔实收对应多条核销；请求键或第三方交易号重放原处理结果。 */
  async recordLeasePayment(
    leaseId: string,
    userId: string,
    input: RecordPaymentInput & { statementIds?: string[] },
    transaction?: EntityManager,
    settlementBillIds: string[] = [],
    purpose?: PaymentReplayScope['purpose'],
  ): Promise<Payment[]> {
    const { statementIds = [] } = input;
    const recovery = purpose === 'statement-recovery';
    const scope = {
      leaseId,
      purpose,
      statementIds,
    };
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    const paymentAmount = roundMoney(request.amount);
    if (paymentAmount <= 0) throw new BadRequestException('收款金额必须大于 0');

    /** 在租约锁内核对请求并一次提交所有账单核销和预付款。 */
    const record = async (manager: EntityManager) => {
      const lease = await this.lockLease(leaseId, manager);
      if (!lease) throw new NotFoundException('租约不存在');
      if (!isImportedLeaseManaged(lease.importHandover))
        throw new BadRequestException('该租约尚未完成数据迁移');

      const replay = await this.replayRequest(
        request.requestId,
        request,
        scope,
        manager,
      );
      if (replay) return replay;
      await this.claimRequest(request.requestId, request, scope, manager);
      const bills = await this.bills(manager).find({
        where: {
          leaseId,
          ...(recovery && { statementId: statementIds[0] }),
          status: recovery
            ? BillStatus.WRITTEN_OFF
            : In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
        },
        relations: { issuance: { statement: true } },
        order: { billingDate: 'ASC', id: 'ASC' },
        lock: { mode: 'pessimistic_write', tables: ['bills'] },
      });

      // 退租或换房同时生成的结算单先结清，再处理同一租约的其他费用。
      const settlement = new Set(settlementBillIds);
      const ordered = [...bills].sort(
        (a, b) =>
          Number(settlement.has(b.id)) - Number(settlement.has(a.id)) ||
          compareReceivables(a, b),
      );
      const byId = new Map(ordered.map((bill) => [bill.id, bill]));
      const available = recovery ? recoverableAmount : collectibleAmount;
      const selected = statementIds.length
        ? statementIds.flatMap((statementId) => {
            const fees = ordered.filter(
              (bill) => bill.statementId === statementId && available(bill) > 0,
            );
            if (!fees.length)
              throw new BadRequestException(
                recovery
                  ? '该账单没有可追缴费用'
                  : '本租约下所选账单没有可收费用',
              );
            return fees.map((fee) => fee.id);
          })
        : [];
      const preferred = selected.map((id) => {
        const bill = byId.get(id);
        if (!bill)
          throw new BadRequestException('指定账单不属于本租约或已不可收款');
        if (!recovery) assertBillPaymentAllowed(bill, paymentAmount);
        byId.delete(id);
        return bill;
      });
      if (
        recovery &&
        paymentAmount > addMoney(...preferred.map(recoverableAmount))
      )
        throw new BadRequestException('追缴金额超过账单剩余核销损失');
      const allocatable = (
        recovery ? preferred : [...preferred, ...byId.values()]
      ).map((bill) => ({
        ...bill,
        totalAmount: recovery
          ? addMoney(bill.paidAmount, recoverableAmount(bill))
          : (bill.confirmedAmount ?? bill.totalAmount),
      }));
      const result = allocatePayment(allocatable, paymentAmount);
      const payment = await this.payments(manager).save(
        this.payments(manager).create({
          leaseId,
          requestId: request.requestId,
          transactionId: request.transactionId ?? null,
          recordedById: userId,
          amount: paymentAmount,
          discountAmount: 0,
          unallocatedAmount: result.remainingPayment,
          method: request.method,
          note: request.note ?? null,
          paidAt: request.paidAt ? new Date(request.paidAt) : new Date(),
        }),
      );
      await this.linkPrimaryBill(
        manager,
        payment,
        result.allocations[0]?.billId ?? null,
      );
      for (const allocation of result.allocations) {
        await this.allocations(manager).save(
          this.allocations(manager).create({
            paymentId: payment.id,
            billId: allocation.billId,
            amount: allocation.amount,
            discountAmount: 0,
          }),
        );
        await this.refreshBillTotals(allocation.billId, manager);
        if (recovery)
          await this.recordWriteOffRecovery(
            ordered.find((bill) => bill.id === allocation.billId)!,
            userId,
            manager,
          );
        await this.outbox.record(
          {
            eventType: DomainEventType.PaymentRecorded,
            aggregateType: AggregateType.Payment,
            aggregateId: payment.id,
            payload: { paymentId: payment.id, billId: allocation.billId },
          },
          manager,
        );
      }
      for (const billId of result.fullyPaidBillIds)
        await this.refreshBillTotals(billId, manager);
      if (result.allocations.length === 0) {
        await this.outbox.record(
          {
            eventType: DomainEventType.PaymentRecorded,
            aggregateType: AggregateType.Payment,
            aggregateId: payment.id,
            payload: { paymentId: payment.id, billId: null },
          },
          manager,
        );
      }
      return [payment];
    };
    if (transaction) return record(transaction);
    try {
      return await this.dataSource.transaction(record);
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const replay = await this.replayRequest(
        request.requestId,
        request,
        scope,
      );
      if (!replay)
        throw new ConflictException('同一 requestId 不能用于不同收款请求');
      return replay;
    }
  }

  private bills(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Bill);
  }

  private payments(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Payment);
  }

  /** 同一事务的 createdAt 相同。旧分摊先于新分摊，时间相同时参考原首项和勾选顺序。 */
  private refundAllocations(payment: Payment, manager: EntityManager) {
    return this.allocations(manager)
      .createQueryBuilder('a')
      .leftJoin(
        'bill_statement_items',
        'item',
        'a."allocationOrder" IS NULL AND item."billId" = a."billId"',
      )
      .leftJoin(
        'cash_request_statements',
        'choice',
        'choice."statementId" = item."statementId" AND choice."requestId" = :requestId',
        { requestId: payment.requestId ?? null },
      )
      .where('a.paymentId = :paymentId', { paymentId: payment.id })
      .setParameter('primaryBill', payment.billId ?? null)
      .orderBy('a."allocationOrder"', 'ASC', 'NULLS FIRST')
      .addOrderBy('a.createdAt', 'ASC')
      .addOrderBy(
        'CASE WHEN a."billId" = :primaryBill THEN 0 ELSE 1 END',
        'ASC',
      )
      .addOrderBy('choice.position', 'ASC', 'NULLS LAST')
      .addOrderBy('a.id', 'ASC')
      .getMany();
  }

  private allocations(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(PaymentAllocation);
  }

  private refunds(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(PaymentRefund);
  }

  private async lockLease(leaseId: string, manager: EntityManager) {
    const lease = await lockLeaseRow(manager, leaseId);
    if (lease?.managementHandoverId)
      throw new BadRequestException('租约已交割，不能登记收退');
    return lease;
  }

  /** 现金流水、核销明细、费用余额和事件由同一事务提交。 */
  private async postRefund(
    manager: EntityManager,
    userId: string,
    request: { requestId: string; method: PaymentMethod },
    parts: { bill: Bill; amount: number }[],
    refundId?: string,
  ) {
    const { bill } = parts[0];
    const payment = await this.payments(manager).save(
      this.payments(manager).create({
        leaseId: bill.leaseId,
        recordedById: userId,
        amount: -addMoney(...parts.map((p) => p.amount)),
        requestId: request.requestId,
        refundId: refundId ?? null,
        discountAmount: 0,
        unallocatedAmount: 0,
        method: request.method,
        paidAt: new Date(),
        note: bill.adjustmentType
          ? '差额调整退付（实际退付登记）'
          : '结算退付（实际退付登记）',
      }),
    );
    await this.linkPrimaryBill(manager, payment, bill.id);
    for (const {
      bill: { id: billId },
      amount,
    } of parts) {
      await this.allocations(manager).save(
        this.allocations(manager).create({
          paymentId: payment.id,
          billId,
          amount: -amount,
          discountAmount: 0,
        }),
      );
      await this.refreshBillTotals(billId, manager);
      await this.outbox.record(
        {
          eventType: DomainEventType.PaymentRecorded,
          aggregateType: AggregateType.Payment,
          aggregateId: payment.id,
          payload: { paymentId: payment.id, billId },
        },
        manager,
      );
    }
    return payment;
  }

  /** 首项按经办人实际核销顺序登记，纯预收款无首项。 */
  private async linkPrimaryBill(
    manager: EntityManager,
    payment: Payment,
    billId: string | null,
  ) {
    if (billId)
      await manager.query(
        'INSERT INTO payment_bills ("paymentId","billId","isPrimary") VALUES ($1,$2,true)',
        [payment.id, billId],
      );
    payment.billId = billId;
  }

  private findTransaction(transactionId: string, manager?: EntityManager) {
    return this.payments(manager).findOne({ where: { transactionId } });
  }

  /** 按原账期顺序读取请求组，保证重放响应顺序与首次一致。 */
  private async findRequest(requestId: string, manager?: EntityManager) {
    const payments = await this.payments(manager).find({
      where: { requestId },
      relations: { primaryBills: true, allocations: true },
    });
    return payments.sort(
      (a, b) =>
        new Date(a.primaryBills?.[0]?.billingDate ?? 0).getTime() -
          new Date(b.primaryBills?.[0]?.billingDate ?? 0).getTime() ||
        (a.billId ?? '').localeCompare(b.billId ?? ''),
    );
  }

  /** 校验请求键对应的原流水组；目标或载荷不同则拒绝复用。 */
  private async replayRequest(
    requestId: string,
    input: RecordPaymentInput,
    scope: PaymentReplayScope,
    manager?: EntityManager,
  ): Promise<Payment[] | null> {
    await this.assertRequestDefinition(
      requestId,
      input,
      scope,
      manager ?? this.dataSource.manager,
    );
    const payments = await this.findRequest(requestId, manager);
    // 回调可能换用新的请求键。交易号命中时仍须核对原收款目标及载荷，唯一约束冲突后同样适用。
    const replayByTransaction = !payments.length && !!input.transactionId;
    if (replayByTransaction && input.transactionId) {
      const original = await this.findTransaction(input.transactionId, manager);
      if (!original) return null;
      if (original.requestId)
        await this.assertRequestDefinition(
          original.requestId,
          input,
          scope,
          manager ?? this.dataSource.manager,
          true,
        );
      else if (scope.statementIds?.length)
        throw new ConflictException('原交易缺少账单选择记录，无法重放');
      payments.push(original);
    }
    if (payments.length === 0) return null;
    const scopeMatches = scope.billId
      ? payments.length === 1 &&
        (payments[0].billId === scope.billId ||
          payments[0].allocations?.some(
            (allocation) => allocation.billId === scope.billId,
          ))
      : payments.every((payment) => payment.leaseId === scope.leaseId);
    const amount = addMoney(...payments.map((payment) => payment.amount));
    const expectedAmount = roundMoney(
      scope.refund ? -input.amount : input.amount,
    );
    const discount = addMoney(
      ...payments.map((payment) => payment.discountAmount),
    );
    const payloadMatches =
      amount === expectedAmount &&
      discount === 0 &&
      payments.every(
        (payment) =>
          payment.method === input.method &&
          (payment.transactionId ?? null) === (input.transactionId ?? null) &&
          (scope.refund || (payment.note ?? null) === (input.note ?? null)) &&
          (!input.paidAt ||
            new Date(payment.paidAt).getTime() ===
              new Date(input.paidAt).getTime()),
      );
    if (
      !scopeMatches ||
      (scope.leaseId &&
        payments.some((payment) => payment.leaseId !== scope.leaseId)) ||
      !payloadMatches
    )
      throw new ConflictException(
        replayByTransaction
          ? '同一外部交易号不能用于不同收款请求'
          : '同一请求编号不能用于不同收款请求',
      );
    for (const payment of payments) {
      payment.bill = payment.primaryBills?.[0] ?? null;
      delete payment.primaryBills;
    }
    return payments;
  }

  private requestDefinition(scope: PaymentReplayScope) {
    if (scope.purpose)
      return { kind: scope.purpose, targetId: scope.statementIds![0] };
    if (scope.statementIds?.length)
      return {
        kind: 'statement-payment',
        targetId: null,
      };

    return {
      kind: scope.paymentId
        ? 'payment-refund'
        : scope.refund
          ? 'refund'
          : scope.billId
            ? 'bill-payment'
            : 'lease-payment',
      targetId: scope.paymentId ?? scope.billId ?? scope.leaseId!,
    };
  }

  /** 核对请求类型、目标及原始时间载荷，防止同键复用于不同操作。 */
  private async assertRequestDefinition(
    requestId: string,
    input: RecordPaymentInput,
    scope: PaymentReplayScope,
    manager: EntityManager,
    replayByTransaction = false,
  ) {
    const rows: Array<{
      kind: string;
      targetId: string | null;
      paidAt: Date | null;
      statementIds: string[];
    }> = await manager.query(
      `SELECT kind, "targetId", "paidAt", ARRAY(SELECT s."statementId" FROM cash_request_statements s
          WHERE s."requestId"=r."requestId" ORDER BY position) AS "statementIds" FROM cash_request_ids r WHERE r."requestId"=$1`,
      [requestId],
    );
    if (!rows?.length) return;
    const expected = this.requestDefinition(scope);
    const actualPaidAt = rows[0].paidAt
      ? new Date(rows[0].paidAt).getTime()
      : null;
    const expectedPaidAt = input.paidAt
      ? new Date(input.paidAt).getTime()
      : null;
    if (
      rows[0].kind !== expected.kind ||
      rows[0].targetId !== expected.targetId ||
      (expected.kind === 'statement-payment' &&
        (rows[0].statementIds.length !== scope.statementIds!.length ||
          rows[0].statementIds.some(
            (id, index) => id !== scope.statementIds![index],
          ))) ||
      actualPaidAt !== expectedPaidAt
    )
      throw new ConflictException(
        replayByTransaction
          ? '同一外部交易号不能用于不同收款请求'
          : '同一请求编号不能用于不同收款请求',
      );
  }

  /** 为新收付款登记请求键，重放请求沿用原流水。 */
  private async claimRequest(
    requestId: string,
    input: RecordPaymentInput,
    scope: PaymentReplayScope,
    manager: EntityManager,
  ) {
    const { kind, targetId } = this.requestDefinition(scope);
    await manager.query(
      `INSERT INTO "cash_request_ids" ("requestId", "kind", "targetId", "paidAt") VALUES ($1, $2, $3, $4)`,
      [requestId, kind, targetId, input.paidAt ? new Date(input.paidAt) : null],
    );
    if (kind === 'statement-payment')
      await manager.query(
        `INSERT INTO cash_request_statements ("requestId",position,"statementId")
        SELECT $1,position,id FROM unnest($2::uuid[]) WITH ORDINALITY s(id,position)`,
        [requestId, scope.statementIds],
      );
  }

  private isUniqueViolation(error: unknown) {
    return (error as { code?: string } | null)?.code === '23505';
  }

  /** 按收款日期、方式和公寓组合筛选收款列表。 */
  private paymentFilters({
    apartmentId,
    method,
    paidFrom,
    paidTo,
  }: ListPaymentsQueryDto) {
    const from =
      paidFrom && new Date(`${paidFrom.slice(0, 10)}T00:00:00+08:00`);
    const to = paidTo && new Date(`${paidTo.slice(0, 10)}T00:00:00+08:00`);
    if (to) to.setUTCDate(to.getUTCDate() + 1);
    return {
      ...(method ? { method } : {}),
      ...(from && to
        ? { paidAt: And(MoreThanOrEqual(from), LessThan(to)) }
        : from
          ? { paidAt: MoreThanOrEqual(from) }
          : to
            ? { paidAt: LessThan(to) }
            : {}),
      ...(apartmentId ? { lease: { room: { apartmentId } } } : {}),
      leaseId: Raw(
        (column) => `NOT EXISTS (SELECT FROM lease_import_handovers h
        WHERE h."leaseId"=${column} AND h."managementStatus" IS DISTINCT FROM 'MANAGED')`,
      ),
    };
  }

  /** 核销账单追缴保留原处置状态，以回收流水减少剩余核销损失。 */
  private async recordWriteOffRecovery(
    bill: Bill,
    userId: string,
    manager: EntityManager,
  ) {
    const updated = await this.bills(manager).findOne({
      where: { id: bill.id },
      relations: {},
    });
    await recordBillAudit(
      manager,
      bill,
      'WRITE_OFF_RECOVERY',
      '核销后追缴收款',
      userId,
      {
        status: updated?.status,
        totalAmount: updated?.totalAmount,
        paidAmount: updated?.paidAmount,
        revision: updated?.revision,
        category: updated?.category,
        confirmation: updated?.confirmation,
      },
    );
  }
  private async depositOriginalId(id: string, manager: EntityManager) {
    const bill = await this.bills(manager).findOneBy({ id });
    return bill?.category === BillCategory.DEPOSIT
      ? (bill.adjustsBillId ?? id)
      : id;
  }

  /** 原单和调整单的实收一起过押金台账，账单抵扣不计为现金。 */
  private async contractDepositCash(
    id: string,
    current: Bill,
    currentCash: number,
    manager?: EntityManager,
  ) {
    const repo = this.bills(manager);
    const bills = await repo.find({
      where: [{ id }, { adjustsBillId: id, category: BillCategory.DEPOSIT }],
      relations: { allocations: true },
    });
    return addMoney(
      currentCash,
      ...bills
        .filter((bill) => bill.id !== current.id)
        .map((bill) =>
          addMoney(
            bill.openingPaidAmount ?? 0,
            ...(bill.allocations ?? []).map((entry) => entry.amount),
          ),
        ),
    );
  }
}
