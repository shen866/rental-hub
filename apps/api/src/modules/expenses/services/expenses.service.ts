import { ExpenseAudit } from '../entities/expense-audit.entity';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { resolvePagination } from '../../../common/utils/paginate';
import { UTILITY_ITEM_NAMES } from '../../bills/entities/bill-item.entity';
import {
  MasterLease,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import {
  ExpenseListView,
  ListExpensesQueryDto,
} from '../dto/list-expenses-query.dto';
import { RecordUtilityBillDto } from '../dto/record-utility-bill.dto';
import { Disbursement } from '../entities/disbursement.entity';
import { ExpenseCategory, ExpenseItem } from '../entities/expense-item.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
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

  /**
   * 应付列表（按视图/合同过滤，含条目、付款）：待办（未付/待抄表）排前，
   * 同组按应付日期升序；分页与关系加载分离，避免集合关系 join 分页错位。
   */
  async list(filters?: ListExpensesQueryDto, page?: number, pageSize?: number) {
    const { skip, take } = resolvePagination(page, pageSize);
    const statuses = this.resolveListStatuses(filters);
    const query = this.expenses()
      .createQueryBuilder('expense')
      .orderBy(
        `CASE expense.status WHEN 'UNPAID' THEN 0 WHEN 'PENDING' THEN 1 WHEN 'PAID' THEN 2 WHEN 'VOID' THEN 3 ELSE 4 END`,
        'ASC',
      )
      .addOrderBy('expense.dueDate', 'ASC')
      .addOrderBy('expense.id', 'ASC');
    if (filters?.source)
      query.andWhere('expense.source = :source', { source: filters.source });
    if (filters?.apartmentId)
      query.andWhere('expense.apartmentId = :apartmentId', {
        apartmentId: filters.apartmentId,
      });
    if (filters?.masterLeaseId)
      query.andWhere('expense.masterLeaseId = :masterLeaseId', {
        masterLeaseId: filters.masterLeaseId,
      });
    if (statuses.length > 0)
      query.andWhere('expense.status IN (:...statuses)', { statuses });

    const total = await query.getCount();
    const pageRows = await query.skip(skip).take(take).getMany();
    if (pageRows.length === 0) return { items: [], total };

    const loaded = await this.expenses().find({
      where: { id: In(pageRows.map((row) => row.id)) },
      relations: {
        apartment: true,
        masterLease: true,
        items: true,
        disbursements: true,
      },
    });
    const byId = new Map(loaded.map((expense) => [expense.id, expense]));
    return {
      items: pageRows.map((row) => byId.get(row.id) as Expense),
      total,
    };
  }

  /** 列表视图 → 状态集合：待办 = 未付 + 待抄表；未指定视图时兼容 status 单值过滤 */
  private resolveListStatuses(filters?: ListExpensesQueryDto): ExpenseStatus[] {
    switch (filters?.view) {
      case ExpenseListView.TODO:
        return [ExpenseStatus.UNPAID, ExpenseStatus.PENDING];
      case ExpenseListView.PAID:
        return [ExpenseStatus.PAID];
      case ExpenseListView.VOID:
        return [ExpenseStatus.VOID];
      case ExpenseListView.ALL:
        return [];
      default:
        return filters?.status ? [filters.status] : [];
    }
  }

  /** 应付详情 */
  async getById(id: string) {
    const expense = await this.expenses().findOne({
      where: { id },
      relations: {
        apartment: true,
        masterLease: true,
        items: true,
        disbursements: true,
      },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    return expense;
  }

  /** 录入房东水电账单（房东直缴合同）：水电条目写实报金额，PENDING→UNPAID */
  async recordUtilityBill(id: string, dto: RecordUtilityBillDto) {
    return this.dataSource.transaction(async (manager) => {
      await this.loadExpenseForUpdate(manager, id);
      const expense = await manager.getRepository(Expense).findOne({
        where: { id },
        relations: { items: true, masterLease: true },
      });
      if (!expense) throw new NotFoundException('应付账单不存在');
      if (expense.status !== ExpenseStatus.PENDING) {
        throw new BadRequestException('当前应付状态不允许录入水电账单');
      }
      if (
        expense.masterLease?.utilityBillingMode !==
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

      {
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
      }

      return manager.getRepository(Expense).findOne({
        where: { id },
        relations: { items: true },
      });
    });
  }

  /** 作废应付：保留原条目与金额、状态置 VOID；已有付款流水的应付不允许作废 */
  async void(id: string, operatorId: string | null = null) {
    await this.dataSource.transaction(async (manager) => {
      const expense = await this.loadExpenseForUpdate(manager, id);
      this.assertExpenseVoidable(expense);
      await this.assertNoExpenseCashFlow(manager, expense, '作废');

      const before = {
        ...expense,
        items: await manager
          .getRepository(ExpenseItem)
          .findBy({ expenseId: id }),
      };
      const after = {
        status: ExpenseStatus.VOID,
        revision: expense.revision + 1,
      };
      await manager.getRepository(Expense).update(id, after);
      // 合同应付作废：出账游标回滚到该出账日，允许后续 billExpensesUpTo 重出（已有付款流水上方已拦截）
      if (expense.source === ExpenseSource.CONTRACT && expense.masterLeaseId) {
        await manager
          .getRepository(MasterLease)
          .createQueryBuilder()
          .update()
          .set({ nextBillingDate: expense.billingDate })
          .where('id = :masterLeaseId')
          .andWhere(
            '"nextBillingDate" IS NULL OR "nextBillingDate" > :billingDate',
          )
          .setParameters({
            masterLeaseId: expense.masterLeaseId,
            billingDate: expense.billingDate,
          })
          .execute();
      }
      await manager.getRepository(ExpenseAudit).save({
        expenseId: id,
        operatorId,
        action: 'VOID',
        reason: '经办人作废',
        before,
        after: { ...before, ...after },
      });
    });

    return this.expenses().findOne({
      where: { id },
      relations: { items: true },
    });
  }

  /** 删除应付：仅允许零额的已结清/已作废应付，且必须不存在任何付款流水（流水是只增台账事实） */
  async remove(id: string) {
    await this.dataSource.transaction(async (manager) => {
      const expense = await this.loadExpenseForUpdate(manager, id);
      this.assertExpenseDeletable(expense);
      await this.assertNoExpenseCashFlow(manager, expense, '删除');
      await manager.getRepository(Expense).delete(id);
    });
  }

  /** 加锁加载应付。FOR UPDATE 不能与关系 JOIN 同用：先锁行，再按需加载关系 */
  private async loadExpenseForUpdate(
    manager: EntityManager,
    id: string,
  ): Promise<Expense> {
    const expense = await manager.getRepository(Expense).findOne({
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    return expense;
  }

  /** 作废状态前置：仅未结清应付，以及零金额的已结清应付（如全免租首期自动结清）可作废 */
  private assertExpenseVoidable(expense: Expense): void {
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
  }

  /** 删除状态前置：仅零额的已结清/已作废应付可删除 */
  private assertExpenseDeletable(expense: Expense): void {
    const isZeroAmountDeletable =
      (expense.status === ExpenseStatus.PAID ||
        expense.status === ExpenseStatus.VOID) &&
      expense.totalAmount === 0;
    if (!isZeroAmountDeletable) {
      throw new BadRequestException(
        `当前应付状态不允许删除（状态：${expense.status}，金额：${expense.totalAmount}，已付：${expense.paidAmount}）`,
      );
    }
  }

  /**
   * 作废/删除前置：应付存在任何付款流水或已付金额时拒绝。
   * 作废只清应付却留已付、删除更会连带抹掉流水证据，都会造成付款记录与应付口径对不上，必须先行冲正。
   */
  private async assertNoExpenseCashFlow(
    manager: EntityManager,
    expense: Expense,
    action: '作废' | '删除',
  ): Promise<void> {
    if (
      await manager
        .getRepository(Disbursement)
        .existsBy({ expenseId: expense.id })
    ) {
      throw new BadRequestException(
        `该应付存在付款流水，不能${action}；请先冲正相关流水`,
      );
    }
    if (expense.paidAmount !== 0) {
      throw new BadRequestException(
        `该应付存在已付 ¥${expense.paidAmount.toFixed(2)}，不能${action}；请先调整已付`,
      );
    }
  }
}
