import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { PaymentMethod } from '../../bills/entities/payment.entity';
import { MasterLeaseQueryService } from '../../master-leases/services/master-lease-query.service';
import { User } from '../../users/entities/user.entity';
import { Disbursement } from '../entities/disbursement.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';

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

/** 付款服务：单应付付款、合同级分摊付款、应付总额回写（与收款服务同构，无抹零） */
@Injectable()
export class ExpensePaymentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeaseQueries: MasterLeaseQueryService,
  ) {}

  private expenses(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Expense);
  }

  private disbursements(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Disbursement);
  }

  /** 付款记录列表（按付款时间倒序，含应付/拿房合同/公寓/房东与操作人；操作人敏感字段不下发） */
  async list(orgId: string, method?: PaymentMethod): Promise<Disbursement[]> {
    const disbursements = await this.disbursements().find({
      where: {
        expense: { organizationId: orgId },
        ...(method ? { method } : {}),
      },
      relations: {
        expense: { masterLease: { apartment: true, landlord: true } },
        paidBy: true,
      },
      order: { paidAt: 'DESC' },
    });
    for (const disbursement of disbursements) {
      if (disbursement.paidBy) {
        delete (disbursement.paidBy as Partial<User>).passwordHash;
      }
    }
    return disbursements;
  }

  /** 回写应付总额/已付/状态 */
  async refreshExpenseTotals(
    expenseId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId },
      relations: { items: true, disbursements: true },
    });
    if (!expense) return;

    const totalAmount = addMoney(...expense.items.map((item) => item.amount));
    const paidAmount = addMoney(
      ...expense.disbursements.map((disbursement) => disbursement.amount),
    );
    const status =
      expense.status === ExpenseStatus.VOID ||
      expense.status === ExpenseStatus.PENDING
        ? expense.status
        : paidAmount >= totalAmount
          ? ExpenseStatus.PAID
          : ExpenseStatus.UNPAID;

    await this.expenses(manager).update(expense.id, {
      totalAmount,
      paidAmount,
      status,
    });
  }

  /** 单应付付款 */
  async recordExpensePayment(
    orgId: string,
    expenseId: string,
    userId: string,
    input: RecordDisbursementInput,
    manager?: EntityManager,
  ): Promise<Disbursement> {
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId, organizationId: orgId },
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
    return disbursement;
  }

  /** 合同级付款：按账期从旧到新分摊到该合同各未结清应付（镜像租约级收款） */
  async recordMasterLeasePayment(
    orgId: string,
    masterLeaseId: string,
    userId: string,
    input: RecordDisbursementInput,
    manager?: EntityManager,
  ): Promise<Disbursement[]> {
    const masterLease = await this.masterLeaseQueries.findById(
      orgId,
      masterLeaseId,
    );
    if (!masterLease) throw new NotFoundException('拿房合同不存在');

    const expenses = await this.expenses(manager).find({
      where: {
        masterLeaseId,
        organizationId: orgId,
        status: Not(In([ExpenseStatus.VOID, ExpenseStatus.PENDING])),
      },
      order: { billingDate: 'ASC' },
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

    // 分摊：实付优先填满旧应付
    const allocations: Array<{ expenseId: string; amount: number }> = [];
    let remainingPayment = paymentAmount;
    for (const expense of expenses) {
      const expenseRemaining = subMoney(
        expense.totalAmount,
        expense.paidAmount,
      );
      if (expenseRemaining <= 0 || remainingPayment <= 0) continue;
      const applyAmount = roundMoney(
        Math.min(remainingPayment, expenseRemaining),
      );
      remainingPayment = subMoney(remainingPayment, applyAmount);
      if (applyAmount > 0)
        allocations.push({ expenseId: expense.id, amount: applyAmount });
    }

    const execute = async (m?: EntityManager) => {
      const created: Disbursement[] = [];
      for (const allocation of allocations) {
        const disbursement = await this.disbursements(m).save(
          this.disbursements(m).create({
            expenseId: allocation.expenseId,
            paidById: userId,
            amount: allocation.amount,
            method: input.method,
            note: input.note ?? null,
            paidAt: input.paidAt ? new Date(input.paidAt) : new Date(),
          }),
        );
        created.push(disbursement);
        await this.refreshExpenseTotals(allocation.expenseId, m);
      }
      return created;
    };
    // 已在事务内（如退房编排）则沿用外部事务，否则自建事务
    if (manager) return execute(manager);
    return this.dataSource.transaction((m) => execute(m));
  }
}
