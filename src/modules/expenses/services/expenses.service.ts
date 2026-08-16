import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpenseItem } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';

/** 应付查询与管理：列表、详情、作废、删除 */
@Injectable()
export class ExpensesService {
  constructor(private readonly dataSource: DataSource) {}

  private expenses() {
    return this.dataSource.getRepository(Expense);
  }

  /** 应付列表（可按状态/合同过滤，含条目、付款） */
  list(
    orgId: string,
    filters?: { status?: ExpenseStatus; masterLeaseId?: string },
  ) {
    return this.expenses().find({
      where: {
        organizationId: orgId,
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.masterLeaseId
          ? { masterLeaseId: filters.masterLeaseId }
          : {}),
      },
      relations: { masterLease: true, items: true, disbursements: true },
      order: { dueDate: 'ASC' },
    });
  }

  /** 应付详情 */
  async getById(orgId: string, id: string) {
    const expense = await this.expenses().findOne({
      where: { id, organizationId: orgId },
      relations: { masterLease: true, items: true, disbursements: true },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    return expense;
  }

  /** 作废应付：条目清零、状态置 VOID */
  async void(orgId: string, id: string) {
    const expense = await this.expenses().findOne({
      where: { id, organizationId: orgId },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');

    // 零金额的已结清应付（如全免租首期自动结清）允许作废
    const isZeroAmountPaid =
      expense.status === ExpenseStatus.PAID &&
      expense.totalAmount === 0 &&
      expense.paidAmount === 0;
    if (
      !isZeroAmountPaid &&
      expense.status !== ExpenseStatus.UNPAID &&
      expense.status !== ExpenseStatus.PENDING
    ) {
      throw new BadRequestException('当前应付状态不允许此操作');
    }

    await this.dataSource.transaction(async (manager) => {
      await manager
        .getRepository(ExpenseItem)
        .update({ expenseId: id }, { amount: 0 });
      await manager.getRepository(Expense).update(id, {
        status: ExpenseStatus.VOID,
        totalAmount: 0,
      });
    });

    return this.expenses().findOne({
      where: { id },
      relations: { items: true },
    });
  }

  /** 删除应付及其付款记录：仅允许零额的已结清/已作废应付 */
  async remove(orgId: string, id: string) {
    const expense = await this.expenses().findOne({
      where: { id, organizationId: orgId },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');

    const isZeroAmountDeletable =
      (expense.status === ExpenseStatus.PAID ||
        expense.status === ExpenseStatus.VOID) &&
      expense.totalAmount === 0;
    if (!isZeroAmountDeletable) {
      throw new BadRequestException(
        `当前应付状态不允许删除（状态：${expense.status}，金额：${expense.totalAmount}，已付：${expense.paidAmount}）`,
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(Disbursement).delete({ expenseId: id });
      await manager.getRepository(Expense).delete(id);
    });
  }
}
