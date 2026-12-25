import {
  lockMasterLeaseRow,
  MasterLeaseQueryService,
} from '../../master-leases';
import { hidePasswordHash } from '../../identity';
import { ExpenseItem } from '../entities/expense-item.entity';
import { groupById } from '../../../common/utils/group-by-id';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  And,
  DataSource,
  EntityManager,
  In,
  LessThan,
  MoreThanOrEqual,
  Not,
  type FindOptionsWhere,
} from 'typeorm';
import type { ListDisbursementsQueryDto } from '../dto/list-disbursements-query.dto';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { startOfDay } from '../../../common/utils/date.util';
import { addMoney, roundMoney } from '../../../common/utils/money.util';
import { paginate } from '../../../common/utils/paginate';
import { allocateOldestFirst } from './settlement.util';
import { recordedSince } from '../../../shared/database/postgres-time';
import { PaymentMethod } from '../../../shared/payment-method.enum';
import { LandlordDepositService } from '../../deposit-accounts';
import { Disbursement } from '../entities/disbursement.entity';
import {
  Expense,
  expenseBalance,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';

/** 付款入参（付款无抹零，与收款侧的不对称点） */
export type RecordDisbursementInput = {
  requestId?: string;
  amount: number;
  method: PaymentMethod;
  note?: string;
  paidAt?: Date | string;
};

type DisbursementReplayScope = {
  expenseId?: string;
  masterLeaseId?: string;
};

/**
 * 校验应付是否允许付款：
 * 已结清或作废的应付不可付款；金额必须大于 0 且不超过剩余应付
 */
export const assertExpensePaymentAllowed = (
  expense: {
    status: ExpenseStatus;
    totalAmount: number;
    paidAmount: number;
    settlementOffsetAmount?: number;
  },
  amount: number,
): void => {
  if (
    expense.status === ExpenseStatus.PAID ||
    expense.status === ExpenseStatus.VOID
  )
    throw new BadRequestException('该应付已结清或作废，不能继续付款');
  if (amount < 0) {
    if (expense.status !== ExpenseStatus.REFUND_PENDING)
      throw new BadRequestException('仅多付应付可以登记追回');
    const recoverable = -expenseBalance(expense);
    if (-amount > recoverable)
      throw new BadRequestException(
        `追回金额不能超过待追回金额 ¥${recoverable.toFixed(2)}`,
      );
    return;
  }
  if (amount === 0) throw new BadRequestException('付款金额必须大于 0');
  const remaining = expenseBalance(expense);
  if (amount > remaining)
    throw new BadRequestException(
      `付款金额不能超过剩余应付 ¥${remaining.toFixed(2)}`,
    );
};

/**
 * 校验付款流水是否可冲正：仅正向付款流水可冲正，且同一笔只能冲正一次。
 * 红冲流水本身已是负向事实，再冲正语义不成立。
 */
export const assertDisbursementReversible = (
  disbursement: Pick<Disbursement, 'amount' | 'reversedAt'>,
): void => {
  if (disbursement.amount <= 0)
    throw new BadRequestException('仅正向付款流水可冲正，冲正流水不可再冲正');
  if (disbursement.reversedAt)
    throw new BadRequestException('该付款流水已冲正，不能重复冲正');
};

/** 付款服务：单应付付款、合同级分摊付款、应付总额回写（与收款服务同构，无抹零） */
@Injectable()
export class ExpensePaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeaseQueries: MasterLeaseQueryService,
    private readonly outbox: OutboxPublisher,
    private readonly landlordDepositService: LandlordDepositService,
  ) {}

  /** 付款记录列表（分页，按付款时间倒序，可按公寓、方式与付款时间范围筛选；含应付/拿房合同/公寓/房东与操作人；操作人敏感字段不下发） */
  async list({
    disbursementId,
    requestId,
    apartmentId,
    method,
    paidFrom,
    paidTo,
    page,
    pageSize,
  }: ListDisbursementsQueryDto): Promise<PaginatedResult<Disbursement>> {
    const where: FindOptionsWhere<Disbursement> = {
      ...(requestId ? { requestId } : {}),
      ...(disbursementId ? { id: disbursementId } : {}),
      ...(method ? { method } : {}),
    };
    const lower = paidFrom && MoreThanOrEqual(startOfDay(paidFrom).toDate());
    const upper = paidTo && LessThan(startOfDay(paidTo).add(1, 'day').toDate());
    if (lower && upper) where.paidAt = And(lower, upper);
    else if (lower) where.paidAt = lower;
    else if (upper) where.paidAt = upper;
    const result = await paginate(
      this.disbursements(),
      {
        where: apartmentId
          ? [
              { ...where, expense: { apartmentId } },
              { ...where, expense: { masterLease: { apartmentId } } },
            ]
          : where,
        relations: {
          expense: {
            apartment: true,
            masterLease: { apartment: true, landlord: true },
          },
          paidBy: true,
        },
        order: { paidAt: 'DESC', id: 'DESC' },
      },
      page,
      pageSize,
    );
    const ids = [
      ...new Set(
        result.items.flatMap((row) => (row.expense ? [row.expense.id] : [])),
      ),
    ];
    const details = ids.length
      ? await this.dataSource.getRepository(ExpenseItem).find({
          where: { expenseId: In(ids) },
          order: { createdAt: 'ASC', id: 'ASC' },
        })
      : [];
    const items = groupById(details, (item) => item.expenseId);
    for (const disbursement of result.items) {
      if (disbursement.expense)
        disbursement.expense.items = items.get(disbursement.expense.id) ?? [];
      hidePasswordHash(disbursement.paidBy);
    }
    return result;
  }

  /** 回写应付总额/已付/状态 */
  async refreshExpenseTotals(
    expenseId: string,
    manager?: EntityManager,
  ): Promise<void> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.refreshExpenseTotals(expenseId, transaction),
      );
    await this.expenses(manager).findOne({
      where: { id: expenseId },
      lock: { mode: 'pessimistic_write' },
    });
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId },
      relations: { items: true, disbursements: true },
    });
    if (!expense) return;

    const totalAmount = addMoney(...expense.items.map((item) => item.amount));
    const paidAmount = addMoney(
      expense.openingPaidAmount ?? 0,
      ...expense.disbursements.map((disbursement) => disbursement.amount),
    );
    const balance = expenseBalance({ ...expense, paidAmount, totalAmount });
    const status =
      expense.status === ExpenseStatus.VOID
        ? ExpenseStatus.VOID
        : balance < 0
          ? ExpenseStatus.REFUND_PENDING
          : balance === 0
            ? ExpenseStatus.PAID
            : ExpenseStatus.UNPAID;

    await this.expenses(manager).update(expense.id, {
      totalAmount,
      paidAmount,
      status,
    });

    // 押金应付账单：实付同步为押金台账 PAY 流水（流水是唯一事实源）
    if (expense.source === ExpenseSource.DEPOSIT && expense.masterLeaseId) {
      const lastDisbursement = [...expense.disbursements].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      )[0];
      const depositExpenses = await this.expenses(manager).find({
        where: {
          masterLeaseId: expense.masterLeaseId,
          source: ExpenseSource.DEPOSIT,
        },
        select: { id: true, paidAmount: true },
      });
      const paid = addMoney(
        paidAmount,
        ...depositExpenses
          .filter((row) => row.id !== expense.id)
          .map((row) => row.paidAmount),
      );
      await this.landlordDepositService.syncPayFromExpense(
        expense.masterLeaseId,
        paid,
        manager,
        lastDisbursement
          ? {
              id: lastDisbursement.id,
              method: lastDisbursement.method,
              paidAt: lastDisbursement.paidAt,
              operatorId: lastDisbursement.paidById,
            }
          : null,
      );
    }
  }

  /** 单应付付款 */
  async recordExpensePayment(
    expenseId: string,
    userId: string,
    input: RecordDisbursementInput,
    manager?: EntityManager,
  ): Promise<Disbursement> {
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    if (!manager) {
      try {
        return await this.dataSource.transaction((transaction) =>
          this.recordExpensePayment(expenseId, userId, request, transaction),
        );
      } catch (error) {
        if (!this.isUniqueViolation(error)) throw error;
        const replay = await this.replayRequest(request.requestId, request, {
          expenseId,
        });
        if (!replay)
          throw new ConflictException('同一 requestId 不能用于不同付款请求');
        return replay[0];
      }
    }
    const target = await this.expenses(manager).findOne({
      where: { id: expenseId },
    });
    if (!target) throw new NotFoundException('应付账单不存在');
    if (target.masterLeaseId)
      await lockMasterLeaseRow(manager, target.masterLeaseId);
    const replay = await this.replayRequest(
      request.requestId,
      request,
      { expenseId },
      manager,
    );
    if (replay) return replay[0];
    await this.claimRequest(request.requestId, request, { expenseId }, manager);
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    assertExpensePaymentAllowed(expense, request.amount);

    const disbursement = await this.disbursements(manager).save(
      this.disbursements(manager).create({
        expenseId: expense.id,
        requestId: request.requestId,
        paidById: userId,
        amount: request.amount,
        method: request.method,
        note: request.note ?? null,
        paidAt: request.paidAt ? new Date(request.paidAt) : new Date(),
      }),
    );
    await this.refreshExpenseTotals(expense.id, manager);
    await this.recordEvent(
      disbursement,
      DomainEventType.DisbursementRecorded,
      manager,
    );
    return disbursement;
  }

  /**
   * 冲正付款流水（整笔全额红冲）：生成等额负向红冲流水并在原流水上留痕，再重算应付已付与状态。
   * 流水只增不改，冲正本身也是一条可追溯的现金事实。
   *
   * 仅正向付款可冲正，同一笔原流水只能冲正一次（reversedAt 前置校验 + reversalOfId 唯一索引兜底）。
   * 不限制应付状态：应付一旦被误作废，更需要能冲正其中的流水来纠正台账。
   */
  async reverseDisbursement(
    disbursementId: string,
    userId: string,
    note: string,
  ): Promise<Disbursement> {
    return this.dataSource.transaction(async (manager) => {
      const target = await this.disbursements(manager).findOne({
        where: { id: disbursementId },
      });
      if (!target) throw new NotFoundException('付款流水不存在');
      const targetExpense = await this.expenses(manager).findOne({
        where: { id: target.expenseId },
      });
      if (!targetExpense) throw new NotFoundException('应付账单不存在');
      if (targetExpense.masterLeaseId)
        await lockMasterLeaseRow(manager, targetExpense.masterLeaseId);
      // 父合同、应付、流水依次加锁，与付款及退房作废路径一致。
      const lockedExpense = await this.expenses(manager).findOne({
        where: { id: target.expenseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedExpense) throw new NotFoundException('应付账单不存在');
      const disbursement = await this.disbursements(manager).findOne({
        where: { id: disbursementId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!disbursement) throw new NotFoundException('付款流水不存在');
      assertDisbursementReversible(disbursement);
      if (
        lockedExpense.source === ExpenseSource.DEPOSIT &&
        lockedExpense.masterLeaseId
      )
        await this.landlordDepositService.assertReversibleByMasterLease(
          lockedExpense.masterLeaseId,
          manager,
        );

      const reversal = await this.disbursements(manager).save(
        this.disbursements(manager).create({
          expenseId: disbursement.expenseId,
          paidById: userId,
          amount: -disbursement.amount,
          method: disbursement.method,
          paidAt: new Date(),
          note: `付款冲正：${note}`,
          reversalOfId: disbursement.id,
        }),
      );
      await this.disbursements(manager).update(disbursement.id, {
        reversedAt: new Date(),
        reversedById: userId,
      });
      await this.refreshExpenseTotals(disbursement.expenseId, manager);
      await this.recordEvent(
        reversal,
        DomainEventType.DisbursementReversed,
        manager,
      );
      return reversal;
    });
  }

  /** 合同级付款：按账期从旧到新分摊到该合同各未结清应付（镜像租约级收款） */
  async recordMasterLeasePayment(
    masterLeaseId: string,
    userId: string,
    input: RecordDisbursementInput,
    manager?: EntityManager,
  ): Promise<Disbursement[]> {
    const request = { ...input, requestId: input.requestId ?? randomUUID() };
    if (!manager) {
      try {
        return await this.dataSource.transaction((transaction) =>
          this.recordMasterLeasePayment(
            masterLeaseId,
            userId,
            request,
            transaction,
          ),
        );
      } catch (error) {
        if (!this.isUniqueViolation(error)) throw error;
        const replay = await this.replayRequest(request.requestId, request, {
          masterLeaseId,
        });
        if (!replay)
          throw new ConflictException('同一 requestId 不能用于不同付款请求');
        return replay;
      }
    }
    const masterLease = await this.masterLeaseQueries.findById(masterLeaseId);
    if (!masterLease) throw new NotFoundException('拿房合同不存在');
    await lockMasterLeaseRow(manager, masterLeaseId);
    const replay = await this.replayRequest(
      request.requestId,
      request,
      { masterLeaseId },
      manager,
    );
    if (replay) return replay;
    await this.claimRequest(
      request.requestId,
      request,
      { masterLeaseId },
      manager,
    );
    const expenses = await this.expenses(manager).find({
      where: {
        masterLeaseId,
        source: In([ExpenseSource.CONTRACT, ExpenseSource.MANUAL]),
        status: Not(ExpenseStatus.VOID),
      },
      order: { billingDate: 'ASC', id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });

    const paymentAmount = roundMoney(request.amount);
    if (paymentAmount <= 0) throw new BadRequestException('付款金额必须大于 0');
    const totalRemaining = expenses.reduce(
      (sum, expense) => addMoney(sum, expenseBalance(expense)),
      0,
    );
    if (paymentAmount > totalRemaining)
      throw new BadRequestException(
        `付款金额不能超过剩余应付 ¥${totalRemaining.toFixed(2)}`,
      );
    const { allocations } = allocateOldestFirst(
      expenses.map((expense) => ({
        id: expense.id,
        remaining: expenseBalance(expense),
      })),
      paymentAmount,
    );

    const created: Disbursement[] = [];
    for (const allocation of allocations) {
      const disbursement = await this.disbursements(manager).save(
        this.disbursements(manager).create({
          expenseId: allocation.targetId,
          requestId: request.requestId,
          paidById: userId,
          amount: allocation.amount,
          method: request.method,
          note: request.note ?? null,
          paidAt: request.paidAt ? new Date(request.paidAt) : new Date(),
        }),
      );
      created.push(disbursement);
      await this.refreshExpenseTotals(allocation.targetId, manager);
      await this.recordEvent(
        disbursement,
        DomainEventType.DisbursementRecorded,
        manager,
      );
    }
    return created;
  }

  private expenses(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Expense);
  }

  private disbursements(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Disbursement);
  }

  /** 按原账期顺序读取请求组，保证重放响应顺序与首次一致。 */
  private async findRequest(requestId: string, manager?: EntityManager) {
    const disbursements = await this.disbursements(manager).find({
      where: { requestId },
      relations: { expense: true },
    });
    return disbursements.sort(
      (a, b) =>
        new Date(a.expense.billingDate).getTime() -
          new Date(b.expense.billingDate).getTime() ||
        a.expenseId.localeCompare(b.expenseId),
    );
  }

  /** 校验请求键对应的原付款组；目标或载荷不同则拒绝复用。 */
  private async replayRequest(
    requestId: string,
    input: RecordDisbursementInput,
    scope: DisbursementReplayScope,
    manager?: EntityManager,
  ): Promise<Disbursement[] | null> {
    await this.assertRequestDefinition(
      requestId,
      input,
      scope,
      manager ?? this.dataSource.manager,
    );
    const disbursements = await this.findRequest(requestId, manager);
    if (disbursements.length === 0) return null;
    const scopeMatches = scope.expenseId
      ? disbursements.length === 1 &&
        disbursements[0].expenseId === scope.expenseId
      : disbursements.every(
          (disbursement) =>
            disbursement.expense?.masterLeaseId === scope.masterLeaseId,
        );
    const payloadMatches =
      addMoney(...disbursements.map((disbursement) => disbursement.amount)) ===
        roundMoney(input.amount) &&
      disbursements.every(
        (disbursement) =>
          disbursement.method === input.method &&
          (disbursement.note ?? null) === (input.note ?? null) &&
          (!input.paidAt ||
            new Date(disbursement.paidAt).getTime() ===
              new Date(input.paidAt).getTime()),
      );
    if (!scopeMatches || !payloadMatches)
      throw new ConflictException('同一 requestId 不能用于不同付款请求');
    for (const disbursement of disbursements)
      delete (disbursement as Partial<Disbursement>).expense;
    return disbursements;
  }

  private requestDefinition(scope: DisbursementReplayScope) {
    return {
      kind: scope.expenseId ? 'expense-payment' : 'master-lease-payment',
      targetId: scope.expenseId ?? scope.masterLeaseId!,
    };
  }

  /** 核对请求类型、目标及原始时间载荷，防止同键复用于不同操作。 */
  private async assertRequestDefinition(
    requestId: string,
    input: RecordDisbursementInput,
    scope: DisbursementReplayScope,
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
      throw new ConflictException('同一 requestId 不能用于不同付款请求');
  }

  private claimRequest(
    requestId: string,
    input: RecordDisbursementInput,
    scope: DisbursementReplayScope,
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

  private recordEvent(
    disbursement: Disbursement,
    eventType:
      | typeof DomainEventType.DisbursementRecorded
      | typeof DomainEventType.DisbursementReversed,
    manager: EntityManager,
  ) {
    return this.outbox.record(
      {
        eventType,
        aggregateType: AggregateType.Disbursement,
        aggregateId: disbursement.id,
        payload: {
          disbursementId: disbursement.id,
          expenseId: disbursement.expenseId,
        },
      },
      manager,
    );
  }
}

export function masterPaymentSince(
  manager: EntityManager,
  masterLeaseId: string,
  since: Date,
) {
  return manager.getRepository(Disbursement).findOne({
    where: {
      expense: { masterLeaseId },
      createdAt: recordedSince(since),
    },
    select: { id: true },
  });
}
