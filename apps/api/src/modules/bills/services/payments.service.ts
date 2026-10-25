import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BillRefund } from '../entities/bill-refund.entity';
import { confirmedTotal, isAmountConfirmed } from '../utils/bill-amounts';
import { recordBillAudit } from '../utils/bill-audit';
import { allocateDepositShares } from '../utils/deposit-allocation';
import { MAX_DISCOUNT_AMOUNT } from '../../../common/utils/settlement.util';
import {
  And,
  DataSource,
  EntityManager,
  Raw,
  In,
  LessThan,
  MoreThanOrEqual,
} from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import { dayRangeOf } from '../../../common/utils/date.util';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { allocatePayment, sumTotalRemaining } from './allocation';
import { DepositStatus } from '../../leases/entities/deposit.entity';
import { Lease } from '../../leases/entities/lease.entity';
import {
  DepositService,
  isImportedLeaseManaged,
  LeaseQueryService,
} from '../../leases';
import { User } from '../../identity/entities/user.entity';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { Payment } from '../entities/payment.entity';
import { PaymentMethod } from '../entities/payment-method.enum';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

/** 收款入参 */
export type RecordPaymentInput = {
  requestId?: string;
  amount: number;
  discountAmount?: number;
  method: PaymentMethod;
  note?: string;
  paidAt?: Date | string;
};

type PaymentReplayScope = {
  billId?: string;
  leaseId?: string;
  refund?: boolean;
};

/**
 * 校验账单是否允许收款：
 * 已结清/作废/待抄表不可收；退付单（负总额）不能收款只能登记退付；
 * 金额必须大于 0；减免 0~10 元，实收+减免不超过剩余应收
 */
export const assertBillPaymentAllowed = (
  bill: {
    status: BillStatus;
    totalAmount: number;
    paidAmount: number;
    confirmedAmount?: number;
  },
  amount: number,
  discountAmount = 0,
): void => {
  if (
    bill.status === BillStatus.REFUND_PENDING ||
    bill.status === BillStatus.PAID ||
    bill.status === BillStatus.VOID
  )
    throw new BadRequestException('该账单已结清或作废，不能继续收款');
  if (bill.status === BillStatus.UNVERIFIED)
    throw new BadRequestException('历史已收尚未核实，请先核实期初金额');
  if (bill.totalAmount < 0)
    throw new BadRequestException('该账单为退付单，不能收款，请登记退付');
  if (amount <= 0) throw new BadRequestException('收款金额必须大于 0');
  if (discountAmount < 0 || discountAmount > MAX_DISCOUNT_AMOUNT)
    throw new BadRequestException('减免金额必须在 0~10 元之间');
  const remaining = subMoney(
    bill.confirmedAmount ?? bill.totalAmount,
    bill.paidAmount,
  );
  const total = addMoney(amount, discountAmount);
  if (total > remaining)
    throw new BadRequestException(
      `收款金额加减免金额不能超过剩余应收 ¥${remaining.toFixed(2)}`,
    );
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

/** 收款服务：单账单收款、租约级分摊收款、账单总额回写 */
@Injectable()
export class PaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leaseQueries: LeaseQueryService,
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  private bills(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Bill);
  }

  private payments(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Payment);
  }

  private lockLease(leaseId: string, manager: EntityManager) {
    return manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** 按原账期顺序读取请求组，保证重放响应顺序与首次一致。 */
  private async findRequest(requestId: string, manager?: EntityManager) {
    const payments = await this.payments(manager).find({
      where: { requestId },
      relations: { bill: true },
    });
    return payments.sort(
      (a, b) =>
        new Date(a.bill.billingDate).getTime() -
          new Date(b.bill.billingDate).getTime() ||
        a.billId.localeCompare(b.billId),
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
    if (payments.length === 0) return null;
    const scopeMatches = scope.billId
      ? payments.length === 1 && payments[0].billId === scope.billId
      : payments.every((payment) => payment.bill?.leaseId === scope.leaseId);
    const amount = addMoney(...payments.map((payment) => payment.amount));
    const expectedAmount = roundMoney(
      scope.refund ? -input.amount : input.amount,
    );
    const discount = addMoney(
      ...payments.map((payment) => payment.discountAmount),
    );
    const payloadMatches =
      amount === expectedAmount &&
      discount === roundMoney(input.discountAmount ?? 0) &&
      payments.every(
        (payment) =>
          payment.method === input.method &&
          (scope.refund || (payment.note ?? null) === (input.note ?? null)) &&
          (!input.paidAt ||
            new Date(payment.paidAt).getTime() ===
              new Date(input.paidAt).getTime()),
      );
    if (!scopeMatches || !payloadMatches)
      throw new ConflictException('同一 requestId 不能用于不同收款请求');
    for (const payment of payments) delete (payment as Partial<Payment>).bill;
    return payments;
  }

  private requestDefinition(scope: PaymentReplayScope) {
    return {
      kind: scope.refund
        ? 'refund'
        : scope.billId
          ? 'bill-payment'
          : 'lease-payment',
      targetId: scope.billId ?? scope.leaseId!,
    };
  }

  /** 核对请求类型、目标及原始时间载荷，防止同键复用于不同操作。 */
  private async assertRequestDefinition(
    requestId: string,
    input: RecordPaymentInput,
    scope: PaymentReplayScope,
    manager: EntityManager,
  ) {
    const rows: Array<{ kind: string; targetId: string; paidAt: Date | null }> =
      await manager.query(
        `SELECT "kind", "targetId", "paidAt" FROM "cash_request_ids" WHERE "requestId" = $1`,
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
      actualPaidAt !== expectedPaidAt
    )
      throw new ConflictException('同一 requestId 不能用于不同收款请求');
  }

  private claimRequest(
    requestId: string,
    input: RecordPaymentInput,
    scope: PaymentReplayScope,
    manager: EntityManager,
  ) {
    const { kind, targetId } = this.requestDefinition(scope);
    return manager.query(
      `INSERT INTO "cash_request_ids" ("requestId", "kind", "targetId", "paidAt") VALUES ($1, $2, $3, $4)`,
      [requestId, kind, targetId, input.paidAt ? new Date(input.paidAt) : null],
    );
  }

  private isUniqueViolation(error: unknown) {
    return (error as { code?: string } | null)?.code === '23505';
  }

  /** 收款记录列表（按收款时间倒序，可按方式与收款时间范围筛选；含账单/租约/房间/租客与操作人；操作人敏感字段不下发） */
  async list(
    method?: PaymentMethod,
    paidFrom?: string,
    paidTo?: string,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<Payment>> {
    const paidAtRange = dayRangeOf(paidFrom, paidTo);
    const result = await paginate(
      this.payments(),
      {
        where: {
          ...(method ? { method } : {}),
          ...(paidAtRange
            ? {
                paidAt: And(
                  MoreThanOrEqual(paidAtRange.from),
                  LessThan(paidAtRange.to),
                ),
              }
            : {}),
          bill: {
            lease: {
              importHandover: Raw(
                (alias) =>
                  `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
              ),
            },
          },
        },
        relations: {
          bill: { lease: { room: { apartment: true }, tenant: true } },
          recordedBy: true,
        },
        order: { paidAt: 'DESC' },
      },
      page,
      pageSize,
    );
    for (const payment of result.items) {
      if (payment.recordedBy) {
        delete (payment.recordedBy as Partial<User>).passwordHash;
      }
    }
    return result;
  }

  /** 回写账单总额/已收/状态，并联动关联押金的已付金额与状态 */
  async refreshBillTotals(
    billId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { items: true, payments: true },
    });
    if (!bill) return;

    const totalAmount = addMoney(...bill.items.map((item) => item.amount));
    const netPaidAmount = addMoney(
      bill.openingPaidAmount ?? 0,
      ...bill.payments.map((payment) =>
        addMoney(payment.amount, payment.discountAmount),
      ),
    );
    const confirmedAmount = confirmedTotal(bill.items);
    const pending = bill.items.some((item) => !isAmountConfirmed(item));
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
          ? totalAmount < 0
            ? BillStatus.UNPAID
            : BillStatus.REFUND_PENDING
          : netPaidAmount === totalAmount
            ? BillStatus.PAID
            : BillStatus.UNPAID;

    await this.bills(manager).update(bill.id, {
      totalAmount,
      confirmedAmount,
      paidAmount: netPaidAmount,
      status,
    });

    if (bill.source !== BillSource.DEPOSIT) {
      const refundRepo = (manager ?? this.dataSource).getRepository(BillRefund);
      const pendingRefund = await refundRepo.findOneBy({ billId });
      const remainingAmount =
        status === BillStatus.REFUND_PENDING
          ? subMoney(netPaidAmount, totalAmount)
          : 0;
      if (pendingRefund)
        await refundRepo.update(pendingRefund.id, { remainingAmount });
      else if (remainingAmount > 0)
        await refundRepo.save({ billId, remainingAmount, auditId: null });
    }

    // 押金实收同步为 CHARGE 流水（流水是唯一事实源）；已退/已抵扣后不再随账单联动。
    // 一张账单可关联多笔押金（首期合并押金条目 / 存量独立押金账单）：
    // 实收先覆盖非押金条目，余额按条目顺序分摊到各押金（口径见 allocateDepositShares）。
    const deposits = await this.depositService.listByBillId(bill.id, manager);
    const activeDeposits = deposits.filter((deposit) =>
      [
        DepositStatus.UNPAID,
        DepositStatus.PARTIAL,
        DepositStatus.PAID,
      ].includes(deposit.status),
    );
    if (activeDeposits.length > 0) {
      // relations 未保证顺序，按付款时间取最新一笔作为押金流水的操作人来源
      const lastPayment = [...bill.payments].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )[0];
      const shares = allocateDepositShares(bill.items, netPaidAmount);
      for (const deposit of activeDeposits) {
        // 条目关联缺失（迁移前存量）时按整单净收、押金额封顶兜底
        const share = deposit.itemId
          ? (shares.get(deposit.itemId) ?? 0)
          : Math.min(netPaidAmount, deposit.amount);
        await this.depositService.syncChargeFromBill(
          deposit.id,
          share,
          manager,
          lastPayment?.recordedById ?? null,
          lastPayment?.id ?? null,
        );
      }
    }
  }

  /** 核销账单追缴保留原处置状态，以回收流水减少剩余核销损失。 */
  private async recordWriteOffRecovery(
    bill: Bill,
    userId: string,
    manager: EntityManager,
  ) {
    if (bill.status !== BillStatus.WRITTEN_OFF) return;
    const updated = await this.bills(manager).findOne({
      where: { id: bill.id },
      relations: { items: true },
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
        items: updated?.items ?? [],
      },
    );
  }

  /** 单账单收款 */
  async recordBillPayment(
    billId: string,
    userId: string,
    input: RecordPaymentInput,
    manager?: EntityManager,
  ): Promise<Payment> {
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    if (!manager) {
      try {
        return await this.dataSource.transaction((transaction) =>
          this.recordBillPayment(billId, userId, request, transaction),
        );
      } catch (error) {
        if (!this.isUniqueViolation(error)) throw error;
        const replay = await this.replayRequest(request.requestId, request, {
          billId,
        });
        if (!replay)
          throw new ConflictException('同一 requestId 不能用于不同收款请求');
        return replay[0];
      }
    }
    const target = await this.bills(manager).findOne({ where: { id: billId } });
    if (!target) throw new NotFoundException('账单不存在');
    await this.lockLease(target.leaseId, manager);
    const replay = await this.replayRequest(
      request.requestId,
      request,
      {
        billId,
      },
      manager,
    );
    if (replay) return replay[0];
    await this.claimRequest(request.requestId, request, { billId }, manager);
    const locked = await this.bills(manager).findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked) throw new NotFoundException('账单不存在');
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (!isImportedLeaseManaged(bill.lease?.importHandover))
      throw new BadRequestException('该账单尚未完成数据迁移，请先完成迁入确认');
    assertBillPaymentAllowed(bill, request.amount, request.discountAmount ?? 0);

    const payment = await this.payments(manager).save(
      this.payments(manager).create({
        billId: bill.id,
        requestId: request.requestId,
        recordedById: userId,
        amount: request.amount,
        discountAmount: request.discountAmount ?? 0,
        method: request.method,
        note: request.note ?? null,
        paidAt: request.paidAt ? new Date(request.paidAt) : new Date(),
      }),
    );
    await this.refreshBillTotals(bill.id, manager);
    await this.recordWriteOffRecovery(bill, userId, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.PaymentRecorded,
        aggregateType: AggregateType.Payment,
        aggregateId: payment.id,
        payload: { paymentId: payment.id, billId: bill.id },
      },
      manager,
    );
    return payment;
  }

  /**
   * 冲正收款流水（整笔全额红冲）：生成等额负向红冲流水并在原流水上留痕，
   * 再重算账单已收与状态；流水只增不改，冲正本身也是一条可追溯的现金事实。
   *
   * 仅正向收款可冲正（退付与红冲流水不可再冲正），同一笔原流水只能冲正一次
   * （reversedAt 前置校验 + reversalOfId 唯一索引兜底）。
   * 不限制账单状态：账单一旦被误作废/核销，更需要能冲正其中的流水来纠正台账。
   */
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
      const targetBill = await this.bills(manager).findOne({
        where: { id: target.billId },
      });
      if (!targetBill) throw new NotFoundException('账单不存在');
      await this.lockLease(targetBill.leaseId, manager);
      // 父租约、账单、流水依次加锁，与收款及退租作废路径一致。
      const lockedBill = await this.bills(manager).findOne({
        where: { id: target.billId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedBill) throw new NotFoundException('账单不存在');
      const payment = await this.payments(manager).findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!payment) throw new NotFoundException('收款流水不存在');
      assertPaymentReversible(payment);
      const hasRefund = await this.payments(manager).find({
        where: { billId: payment.billId },
      });
      if (hasRefund.some((flow) => flow.amount < 0 && !flow.reversalOfId))
        throw new BadRequestException(
          '该账单已登记实际退款，请通过退款纠错处理原收款',
        );
      await this.depositService.assertReversibleByBill(payment.billId, manager);

      const reversal = await this.payments(manager).save(
        this.payments(manager).create({
          billId: payment.billId,
          recordedById: userId,
          amount: -payment.amount,
          discountAmount: -payment.discountAmount,
          method: payment.method,
          paidAt: new Date(),
          note: `收款冲正：${note}`,
          reversalOfId: payment.id,
        }),
      );
      await this.payments(manager).update(payment.id, {
        reversedAt: new Date(),
        reversedById: userId,
      });
      await this.refreshBillTotals(payment.billId, manager);
      await this.outbox.record(
        {
          eventType: DomainEventType.PaymentReversed,
          aggregateType: AggregateType.Payment,
          aggregateId: reversal.id,
          payload: { paymentId: reversal.id, billId: payment.billId },
        },
        manager,
      );
      return reversal;
    });
  }

  /** 锁定父租约与账单后登记实际退付；同一请求重试返回原退款流水。 */
  async recordRefund(
    billId: string,
    userId: string,
    input: { amount: number; method: PaymentMethod; requestId?: string },
  ) {
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    try {
      return await this.dataSource.transaction(async (manager) => {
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
          !(
            (bill.source === BillSource.SETTLEMENT && bill.totalAmount < 0) ||
            bill.status === BillStatus.REFUND_PENDING
          ) ||
          request.method === PaymentMethod.DEPOSIT_DEDUCT
        ) {
          throw new BadRequestException('仅退租结算账单的净退付额可登记退付');
        }
        if (
          bill.status === BillStatus.VOID ||
          bill.status === BillStatus.WRITTEN_OFF
        ) {
          throw new BadRequestException('账单已作废或核销，不能登记退付');
        }
        const available = roundMoney(
          subMoney(bill.paidAmount, bill.totalAmount),
        );
        const amount = roundMoney(request.amount);
        if (amount <= 0 || amount > available)
          throw new BadRequestException(
            `退付金额不能超过可退付金额 ¥${available.toFixed(2)}`,
          );
        const payment = await this.payments(manager).save(
          this.payments(manager).create({
            billId,
            recordedById: userId,
            amount: -amount,
            requestId: request.requestId,
            refundId: refund?.id ?? null,
            discountAmount: 0,
            method: request.method,
            paidAt: new Date(),
            note: '结算退付（实际退付登记）',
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
        return payment;
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const replay = await this.replayRequest(request.requestId, request, {
        billId,
        refund: true,
      });
      if (!replay)
        throw new ConflictException('同一 requestId 不能用于不同收款请求');
      return replay[0];
    }
  }

  /** 租约级收款：父租约串行化分摊，同一请求键重放整个原流水组。 */
  async recordLeasePayment(
    leaseId: string,
    userId: string,
    input: RecordPaymentInput,
  ): Promise<Payment[]> {
    const lease = await this.leaseQueries.findById(leaseId);
    if (!lease) throw new NotFoundException('租约不存在');
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    const paymentAmount = roundMoney(request.amount);
    const discount = roundMoney(request.discountAmount ?? 0);
    if (paymentAmount <= 0) throw new BadRequestException('收款金额必须大于 0');
    if (discount < 0 || discount > MAX_DISCOUNT_AMOUNT)
      throw new BadRequestException('减免金额必须在 0~10 元之间');

    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.lockLease(leaseId, manager);
        const replay = await this.replayRequest(
          request.requestId,
          request,
          { leaseId },
          manager,
        );
        if (replay) return replay;
        await this.claimRequest(
          request.requestId,
          request,
          { leaseId },
          manager,
        );
        const bills = await this.bills(manager).find({
          where: {
            leaseId,
            status: In([
              BillStatus.UNPAID,
              BillStatus.PENDING,
              BillStatus.WRITTEN_OFF,
            ]),
          },
          order: { billingDate: 'ASC', id: 'ASC' },
          lock: { mode: 'pessimistic_write' },
        });

        const allocatable = bills.map((bill) => ({
          ...bill,
          totalAmount: bill.confirmedAmount ?? bill.totalAmount,
        }));
        const totalRemaining = sumTotalRemaining(allocatable);
        const totalSettlement = addMoney(paymentAmount, discount);
        if (totalSettlement > totalRemaining)
          throw new BadRequestException(
            `收款金额加减免金额不能超过剩余应收 ¥${totalRemaining.toFixed(2)}`,
          );

        const { allocations, fullyPaidBillIds } = allocatePayment(
          allocatable,
          paymentAmount,
          discount,
        );
        const created: Payment[] = [];
        for (const allocation of allocations) {
          const payment = await this.payments(manager).save(
            this.payments(manager).create({
              billId: allocation.billId,
              requestId: request.requestId,
              recordedById: userId,
              amount: allocation.amount,
              discountAmount: allocation.discount,
              method: request.method,
              note: request.note ?? null,
              paidAt: request.paidAt ? new Date(request.paidAt) : new Date(),
            }),
          );
          created.push(payment);
          await this.refreshBillTotals(allocation.billId, manager);
          const originalBill = bills.find(
            (bill) => bill.id === allocation.billId,
          );
          if (originalBill)
            await this.recordWriteOffRecovery(originalBill, userId, manager);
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
        for (const billId of fullyPaidBillIds)
          await this.refreshBillTotals(billId, manager);
        return created;
      });
    } catch (error) {
      if (!this.isUniqueViolation(error)) throw error;
      const replay = await this.replayRequest(request.requestId, request, {
        leaseId,
      });
      if (!replay)
        throw new ConflictException('同一 requestId 不能用于不同收款请求');
      return replay;
    }
  }
}
