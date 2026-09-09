import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { paginate } from '../../../common/utils/paginate';
import { UTILITY_ITEM_NAMES } from '../../bills/entities/bill-item.entity';
import { UtilityBillingMode } from '../../master-leases/entities/master-lease.entity';
import { RecordUtilityBillDto } from '../dto/record-utility-bill.dto';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import { ExpensePaymentsService } from './expense-payments.service';

/** 应付查询与管理：列表、详情、作废、删除、房东水电账单录入 */
@Injectable()
export class ExpensesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly expensePayments: ExpensePaymentsService,
  ) {}

  private expenses() {
    return this.dataSource.getRepository(Expense);
  }

  /** 应付列表（可按状态/合同过滤，含条目、付款） */
  list(
    filters?: { status?: ExpenseStatus; masterLeaseId?: string },
    page?: number,
    pageSize?: number,
  ) {
    return paginate(
      this.expenses(),
      {
        where: {
          ...(filters?.status ? { status: filters.status } : {}),
          ...(filters?.masterLeaseId
            ? { masterLeaseId: filters.masterLeaseId }
            : {}),
        },
        relations: { masterLease: true, items: true, disbursements: true },
        order: { dueDate: 'ASC' },
      },
      page,
      pageSize,
    );
  }

  /** 应付详情 */
  async getById(id: string) {
    const expense = await this.expenses().findOne({
      where: { id },
      relations: { masterLease: true, items: true, disbursements: true },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    return expense;
  }

  /** 录入房东水电账单（房东直缴合同）：水电条目写实报金额，PENDING→UNPAID */
  async recordUtilityBill(id: string, dto: RecordUtilityBillDto) {
    const expense = await this.expenses().findOne({
      where: { id },
      relations: { items: true, masterLease: true },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    if (expense.status !== ExpenseStatus.PENDING) {
      throw new BadRequestException('当前应付状态不允许录入水电账单');
    }
    if (
      expense.masterLease.utilityBillingMode !==
      UtilityBillingMode.LANDLORD_BILL
    ) {
      throw new BadRequestException('该合同为抄表结算，请通过抄表补齐水电');
    }

    const utilityItem = (name: string) =>
      expense.items.find(
        (item) =>
          item.category === ExpenseCategory.UTILITY && item.name === name,
      );
    const waterItem = utilityItem(UTILITY_ITEM_NAMES.WATER);
    const powerItem = utilityItem(UTILITY_ITEM_NAMES.POWER);

    await this.dataSource.transaction(async (manager) => {
      const items = manager.getRepository(ExpenseItem);
      if (waterItem) {
        await items.update(waterItem.id, {
          amount: dto.waterAmount,
          ...(dto.note ? { note: dto.note } : {}),
        });
      }
      if (powerItem) {
        await items.update(powerItem.id, {
          amount: dto.powerAmount,
          ...(dto.note ? { note: dto.note } : {}),
        });
      }
      await manager.getRepository(Expense).update(expense.id, {
        status: ExpenseStatus.UNPAID,
      });
      // 回写总额与状态
      await this.expensePayments.refreshExpenseTotals(expense.id, manager);
    });

    return this.expenses().findOne({
      where: { id },
      relations: { items: true },
    });
  }

  /** 作废应付：条目清零、状态置 VOID */
  async void(id: string) {
    const expense = await this.expenses().findOne({
      where: { id },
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
  async remove(id: string) {
    const expense = await this.expenses().findOne({
      where: { id },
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
