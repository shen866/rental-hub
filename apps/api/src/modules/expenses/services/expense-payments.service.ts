import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  And,
  DataSource,
  EntityManager,
  In,
  LessThan,
  MoreThanOrEqual,
  Not,
} from 'typeorm';
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { dayRangeOf } from '../../../common/utils/date.util';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { paginate } from '../../../common/utils/paginate';
import {
  allocateOldestFirst,
  hidePasswordHash,
  resolveSettlementStatus,
} from '../../../common/utils/settlement.util';
import { PaymentMethod } from '../../bills/entities/payment-method.enum';
import {
  LandlordDepositService,
  MasterLeaseQueryService,
} from '../../master-leases';
import { Disbursement } from '../entities/disbursement.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';

/** 付款入参（付款无抹零，与收款侧的不对称点） */
export type RecordDisbursementInput = {
  amount: number;
  method: PaymentMethod;
  note?: string;
  paidAt?: Date | string;
};

/**
 * 校验应付是否允许付款：
 * 已结清/作废/待总表读数不可付；金额必须大于 0 且不超过剩余应付
 */
export const assertExpensePaymentAllowed = (
  expense: {
    status: ExpenseStatus;
    totalAmount: number;
    paidAmount: number;
  },
  amount: number,
): void => {
  if (
    expense.status === ExpenseStatus.PAID ||
    expense.status === ExpenseStatus.VOID
  )
    throw new BadRequestException('该应付已结清或作废，不能继续付款');
  if (expense.status === ExpenseStatus.PENDING)
    throw new BadRequestException('该应付总表水电数据待补齐，暂时不能付款');
  if (amount <= 0) throw new BadRequestException('付款金额必须大于 0');
  const remaining = subMoney(expense.totalAmount, expense.paidAmount);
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

  private expenses(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Expense);
  }

  private disbursements(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Disbursement);
  }

  /** 付款记录列表（分页，按付款时间倒序，可按方式与付款时间范围筛选；含应付/拿房合同/公寓/房东与操作人；操作人敏感字段不下发） */
  async list(
    method?: PaymentMethod,
    paidFrom?: string,
    paidTo?: string,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<Disbursement>> {
    const paidAtRange = dayRangeOf(paidFrom, paidTo);
    const result = await paginate(
      this.disbursements(),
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
        },
        relations: {
          expense: { masterLease: { apartment: true, landlord: true } },
          paidBy: true,
        },
        order: { paidAt: 'DESC' },
      },
      page,
      pageSize,
    );
    for (const disbursement of result.items) {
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
      ...expense.disbursements.map((disbursement) => disbursement.amount),
    );
    const status = resolveSettlementStatus(expense.status, {
      frozenStatuses: [ExpenseStatus.VOID, ExpenseStatus.PENDING] as const,
      totalAmount,
      paidAmount,
      paidStatus: ExpenseStatus.PAID,
      unpaidStatus: ExpenseStatus.UNPAID,
    });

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
      await this.landlordDepositService.syncPayFromExpense(
        expense.masterLeaseId,
        paidAmount,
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
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.recordExpensePayment(expenseId, userId, input, transaction),
      );
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    assertExpensePaymentAllowed(expense, input.amount);

    const disbursement = await this.disbursements(manager).save(
      this.disbursements(manager).create({
        expenseId: expense.id,
        paidById: userId,
        amount: input.amount,
        method: input.method,
        note: input.note ?? null,
        paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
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
      // 先锁应付行（与付款路径同一把锁），再锁流水行，避免并发冲正/付款丢写应付金额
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
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.recordMasterLeasePayment(
          masterLeaseId,
          userId,
          input,
          transaction,
        ),
      );
    const masterLease = await this.masterLeaseQueries.findById(masterLeaseId);
    if (!masterLease) throw new NotFoundException('拿房合同不存在');

    const expenses = await this.expenses(manager).find({
      where: {
        masterLeaseId,
        source: ExpenseSource.CONTRACT,
        status: Not(In([ExpenseStatus.VOID, ExpenseStatus.PENDING])),
      },
      order: { billingDate: 'ASC', id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });

    const paymentAmount = roundMoney(input.amount);
    if (paymentAmount <= 0) throw new BadRequestException('付款金额必须大于 0');

    const totalRemaining = expenses.reduce(
      (sum, expense) =>
        addMoney(sum, subMoney(expense.totalAmount, expense.paidAmount)),
      0,
    );
    if (paymentAmount > totalRemaining)
      throw new BadRequestException(
        `付款金额不能超过剩余应付 ¥${totalRemaining.toFixed(2)}`,
      );

    // 分摊：实付优先填满旧应付（共享算法，与租约级收款同源；付款无减免）
    const { allocations } = allocateOldestFirst(
      expenses.map((expense) => ({
        id: expense.id,
        remaining: subMoney(expense.totalAmount, expense.paidAmount),
      })),
      paymentAmount,
    );

    const created: Disbursement[] = [];
    for (const allocation of allocations) {
      created.push(
        await this.recordExpensePayment(
          allocation.targetId,
          userId,
          { ...input, amount: allocation.amount },
          manager,
        ),
      );
    }
    return created;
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
