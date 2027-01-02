import { ManualExpenseType } from '../dto/manual-expense.dto';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import { ExpenseItem } from '../entities/expense-item.entity';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { addMoney } from '../../../common/utils/money.util';
import { resolvePagination } from '../../../common/utils/paginate';
import {
  correctedMasterRentPeriods,
  requireMasterLease,
  MasterLeaseLifecycleService,
} from '../../master-leases';
import {
  ExpenseListView,
  ListExpensesQueryDto,
} from '../dto/list-expenses-query.dto';
import type { ExpenseSummaryResponseDto } from '../dto/expense-summary-response.dto';
import { Disbursement } from '../entities/disbursement.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';

dayjs.extend(utc);

/** 账期边界（YYYY-MM → [起, 止)） */
type PeriodRange = { start: Date; end: Date };

/** 应付查询与管理：列表、详情、作废、删除 */
@Injectable()
export class ExpensesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
  ) {}

  /** 已出账的未付余额，与退房清算的应付范围一致。 */
  async outstanding(masterLeaseId: string) {
    const row = await this.expenses()
      .createQueryBuilder('expense')
      .select(
        'COALESCE(SUM(GREATEST(expense.totalAmount - expense.paidAmount - expense.settlementOffsetAmount, 0)), 0)',
        'amount',
      )
      .where('expense.masterLeaseId = :masterLeaseId', { masterLeaseId })
      .andWhere('expense.source IN (:...sources)', {
        sources: [ExpenseSource.CONTRACT, ExpenseSource.MANUAL],
      })
      .andWhere('expense.status NOT IN (:...statuses)', {
        statuses: [ExpenseStatus.PAID, ExpenseStatus.VOID],
      })
      .getRawOne<{ amount: string }>();
    return Number(row?.amount ?? 0);
  }

  /**
   * 应付列表（按视图/合同过滤，含条目、付款）：待办（未付/待补录外部账单）排前，
   * 同组按应付日期升序；分页与关系加载分离，避免集合关系 join 分页错位。
   */
  async list(filters?: ListExpensesQueryDto, page?: number, pageSize?: number) {
    const { skip, take } = resolvePagination(page, pageSize);
    const statuses = this.resolveListStatuses(filters);
    const query = this.expenses()
      .createQueryBuilder('expense')
      .orderBy(
        `CASE expense.status WHEN 'UNPAID' THEN 0 WHEN 'PAID' THEN 2 WHEN 'VOID' THEN 3 ELSE 4 END`,
        'ASC',
      )
      .addOrderBy('expense.dueDate', 'ASC')
      .addOrderBy('expense.id', 'ASC');
    if (filters?.expenseType)
      query.andWhere('expense.expenseType = :expenseType', {
        expenseType: filters.expenseType,
      });
    if (filters?.source)
      query.andWhere('expense.source = :source', { source: filters.source });
    if (filters?.apartmentId) {
      query.andWhere(
        '("expense"."apartmentId" = :apartmentId OR "expense"."masterLeaseId" IN (SELECT "masterLease"."id" FROM "master_leases" "masterLease" WHERE "masterLease"."apartmentId" = :apartmentId))',
        { apartmentId: filters.apartmentId },
      );
    }
    if (filters?.masterLeaseId)
      query.andWhere(
        '(expense.masterLeaseId = :masterLeaseId OR expense.utilityContractId = :masterLeaseId)',
        {
          masterLeaseId: filters.masterLeaseId,
        },
      );
    if (statuses.length > 0)
      query.andWhere('expense.status IN (:...statuses)', { statuses });

    const total = await query.getCount();
    const pageRows = await query.skip(skip).take(take).getMany();
    if (pageRows.length === 0) return { items: [], total };

    const loaded = await this.expenses().find({
      where: { id: In(pageRows.map((row) => row.id)) },
      relations: {
        apartment: true,
        masterLease: { apartment: true },
        items: true,
        disbursements: true,
      },
    });
    const byId = new Map(
      loaded.map((expense) => [expense.id, this.withApartment(expense)]),
    );
    return {
      items: pageRows.map((row) => byId.get(row.id) as Expense),
      total,
    };
  }

  /** 应付详情 */
  async getById(id: string) {
    const expense = await this.expenses().findOne({
      where: { id },
      relations: {
        apartment: true,
        masterLease: { apartment: true },
        items: true,
        disbursements: true,
      },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    return this.withApartment(expense);
  }

  /**
   * 支出汇总（按类别，某账期）：
   * - 固定支出（房租）：合同租金应付按出账日归期（billingDate ∈ [月初, 次月初)），
   *   剔除作废账单；应付 = Σ totalAmount，已付 = Σ paidAmount。
   * - 水电 / 其他支出：按实际支付统计——账期内 paidAt 的付款流水（被红冲的原流水
   *   reversedAt 非空、红冲单本身 reversalOfId 非空，均排除），按其所属应付的
   *   历史水电账单或手工支出的费用分类归集。
   */
  async summary(
    period?: string,
    apartmentId?: string,
  ): Promise<ExpenseSummaryResponseDto> {
    const resolvedPeriod = period ?? dayjs.utc().format('YYYY-MM');
    const { start, end } = this.resolvePeriod(resolvedPeriod);

    const expensesInPeriod = (
      await this.expenses().find({
        relations: { masterLease: true },
      })
    ).filter(
      (expense) =>
        expense.status !== ExpenseStatus.VOID &&
        this.inPeriod(expense.billingDate, start, end) &&
        this.belongsToApartment(expense, apartmentId),
    );
    const rentInPeriod = expensesInPeriod.filter(
      (expense) =>
        expense.source === ExpenseSource.CONTRACT &&
        expense.billKind === ExpenseBillKind.RENT,
    );
    const rentPayable = addMoney(
      ...rentInPeriod.map((expense) => expense.totalAmount),
    );
    const rentPaid = addMoney(
      ...rentInPeriod.map((expense) => expense.paidAmount),
    );

    const disbursements = await this.disbursements().find({
      relations: { expense: { masterLease: true } },
    });
    const monthStart = dayjs.utc(start).subtract(8, 'hour').toDate();
    const monthEnd = dayjs.utc(end).subtract(8, 'hour').toDate();
    const totalPaid = addMoney(
      ...disbursements
        .filter(
          (item) =>
            item.paidAt >= monthStart &&
            item.paidAt < monthEnd &&
            this.belongsToApartment(item.expense, apartmentId),
        )
        .map((item) => item.amount),
    );
    // 红冲语义：被红冲的原流水 reversedAt 非空、红冲单本身 reversalOfId 非空，两者都排除
    const paidInPeriod = disbursements.filter(
      (disbursement) =>
        disbursement.reversedAt === null &&
        disbursement.reversalOfId === null &&
        disbursement.paidAt >= start &&
        disbursement.paidAt < end &&
        this.belongsToApartment(disbursement.expense, apartmentId),
    );
    const utilityPaid = addMoney(
      ...paidInPeriod
        .filter(
          (disbursement) =>
            disbursement.expense.billKind === ExpenseBillKind.UTILITY ||
            (disbursement.expense.source === ExpenseSource.MANUAL &&
              disbursement.expense.expenseType === ManualExpenseType.UTILITY),
        )
        .map((disbursement) => disbursement.amount),
    );
    const otherPaid = addMoney(
      ...paidInPeriod
        .filter(
          (disbursement) =>
            disbursement.expense.source === ExpenseSource.MANUAL &&
            disbursement.expense.expenseType !== ManualExpenseType.UTILITY,
        )
        .map((disbursement) => disbursement.amount),
    );

    return {
      period: resolvedPeriod,
      totalPayable: addMoney(
        ...expensesInPeriod.map((item) => item.totalAmount),
      ),
      totalPaid,
      rent: { payable: rentPayable.toFixed(2), paid: rentPaid.toFixed(2) },
      utility: { paid: utilityPaid.toFixed(2) },
      other: { paid: otherPaid.toFixed(2) },
    };
  }

  /** 作废应付：保留原条目与金额、状态置 VOID；已有付款流水的应付不允许作废 */
  async void(id: string, operatorId: string | null = null) {
    await this.dataSource.transaction(async (manager) => {
      const expense = await this.loadExpenseForUpdate(manager, id);
      this.assertExpenseVoidable(expense);
      const adjustments = await manager.getRepository(Expense).existsBy({
        adjustsExpenseId: id,
        status: Not(ExpenseStatus.VOID),
      });
      if (adjustments)
        throw new BadRequestException('该应付已有合同差额单，请先处理关联差额');
      this.assertNoExpenseCashFlow(expense, '作废');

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
      if (
        expense.source === ExpenseSource.CONTRACT &&
        expense.masterLeaseId &&
        !expense.adjustsExpenseId
      ) {
        const contract = await requireMasterLease(
          manager,
          expense.masterLeaseId,
        );
        const period = correctedMasterRentPeriods(contract).find(
          (entry) => entry.expenseId === expense.id,
        );
        const start = period?.scheduledStart ?? period?.start;
        await this.masterLeaseLifecycle.resetBillingCursorIfAfter(
          manager,
          expense.masterLeaseId,
          start ? dayjs.utc(start).toDate() : expense.periodStart,
        );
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

  private expenses() {
    return this.dataSource.getRepository(Expense);
  }

  private disbursements() {
    return this.dataSource.getRepository(Disbursement);
  }

  /** 列表视图 → 状态集合：待办 = 未付 + 待补录外部账单 */
  private resolveListStatuses(filters?: ListExpensesQueryDto): ExpenseStatus[] {
    switch (filters?.view) {
      case ExpenseListView.TODO:
        return [ExpenseStatus.UNPAID];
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

  /** 解析 YYYY-MM 账期边界（口径同 ledger：billingDate ∈ [月初, 次月初)） */
  private resolvePeriod(period: string): PeriodRange {
    const parsed = dayjs.utc(`${period}-01`, 'YYYY-MM-DD');
    if (!parsed.isValid()) throw new NotFoundException('账期格式应为 YYYY-MM');
    return {
      start: parsed.startOf('month').toDate(),
      end: parsed.add(1, 'month').startOf('month').toDate(),
    };
  }

  /** date 字段是否落在 [start, end)（按天粒度，UTC） */
  private inPeriod(date: Date, start: Date, end: Date): boolean {
    const day = dayjs.utc(date);
    return day.isBefore(end, 'day') && !day.isBefore(start, 'day');
  }

  private withApartment(expense: Expense) {
    if (!expense.masterLease) return expense;
    return {
      ...expense,
      apartmentId: expense.masterLease.apartmentId,
      apartment: expense.masterLease.apartment,
    };
  }

  private belongsToApartment(expense: Expense, apartmentId?: string): boolean {
    if (!apartmentId) return true;
    return (
      expense.apartmentId === apartmentId ||
      expense.masterLease?.apartmentId === apartmentId
    );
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
    if (expense.settlementOffsetAmount)
      throw new BadRequestException('已有差额冲抵的应付不能作废');
    const isZeroAmountPaid =
      expense.status === ExpenseStatus.PAID &&
      expense.totalAmount === 0 &&
      expense.paidAmount === 0;
    if (!isZeroAmountPaid && expense.status !== ExpenseStatus.UNPAID) {
      throw new BadRequestException('当前应付状态不允许此操作');
    }
  }

  /**
   * 作废前要求净已付为零；完整冲正后仍保留全部流水。
   * 作废只清应付却留已付、删除更会连带抹掉流水证据，都会造成付款记录与应付口径对不上，必须先行冲正。
   */
  private assertNoExpenseCashFlow(
    expense: Expense,
    action: '作废' | '删除',
  ): void {
    if (expense.paidAmount !== 0) {
      throw new BadRequestException(
        `该应付存在已付 ¥${expense.paidAmount.toFixed(2)}，不能${action}；请先调整已付`,
      );
    }
  }
}
