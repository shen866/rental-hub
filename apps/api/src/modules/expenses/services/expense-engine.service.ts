import { businessContext } from '../../../shared/database/business-context';
import { LandlordDepositService } from '../../deposit-accounts';
import {
  cycleMonthsOn,
  cycleRentOn,
} from '../../../common/utils/billing-cycle';
import { datedTermOn } from '../../../common/utils/dated-rates';
import {
  businessDateStart,
  businessToday,
  dateKeyOf,
  startOfDay,
} from '../../../common/utils/date.util';
import {
  runBillingTarget,
  pendingBillingAttempts,
} from '../../../common/utils/billing-attempt';
import { Injectable, NotFoundException } from '@nestjs/common';
import {
  Between,
  DataSource,
  EntityManager,
  IsNull,
  MoreThan,
  Not,
} from 'typeorm';
import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { CYCLE_MONTHS } from '../../leases/entities/lease.entity';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  EscalationType,
  MasterLease,
  activeMasterRentChanges,
  type MasterLeaseRentChangeRecord,
  correctedMasterRentPeriods,
  type MasterLeaseEscalation,
  type MasterLeaseRentPeriod,
} from '../../master-leases/entities/master-lease.entity';
import {
  MasterLeaseLifecycleService,
  MasterLeaseQueryService,
} from '../../master-leases';
import { ExpenseItem, ExpenseCategory } from '../entities/expense-item.entity';
import {
  Expense,
  expenseBalance,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import { ExpensePaymentsService } from './expense-payments.service';
import { SystemState } from '../../setup/entities/system-state.entity';

const DEFAULT_BILLING_LEAD_DAYS = 7;

function paymentDateOf(periodStart: Date, paymentDay: number): Date {
  const month = startOfDay(periodStart).startOf('month');
  return month.date(Math.min(paymentDay, month.daysInMonth())).toDate();
}

type RentPeriod = { start: Date; end: Date; dueDate: Date; amount: number };

type RentReconciliation = {
  cursor: Date;
  rows: {
    original: Expense;
    scheduledStart: Date;
    previous?: RentPeriod;
    proposed?: RentPeriod;
  }[];
  invoiceRevisions: [string, Date, ExpenseStatus, number][];
};

/**
 * 应付出账引擎：按合同生成整租租金应付，水电由人工登记。
 * 幂等约定：同拿房合同同出账日已有未作废应付即返回，不重复出账。
 */
@Injectable()
export class ExpenseEngineService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: ExpensePaymentsService,
    private readonly masterLeaseQueries: MasterLeaseQueryService,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
    private readonly landlordDeposits: LandlordDepositService,
  ) {}

  /** 起收租日期（T1 决策：首个应付账期判定依据；缺省回退 startDate 兼容旧数据） */
  resolveRentStart(masterLease: MasterLease): Date {
    return masterLease.rentStartDate
      ? startOfDay(masterLease.rentStartDate).toDate()
      : startOfDay(masterLease.startDate).toDate();
  }

  /**
   * 出账原点：接管出账起点（billingFromDate，数据迁移写入）钳制下界，缺省回退起收租日期。
   * billingFromDate 为 null 的合同（新建、续租）行为与之前完全一致。
   */
  resolveBillingOrigin(masterLease: MasterLease): Date {
    const rentStart = this.resolveRentStart(masterLease);
    if (!masterLease.billingFromDate) return rentStart;
    const from = startOfDay(masterLease.billingFromDate);
    return from.isAfter(startOfDay(rentStart), 'day')
      ? from.toDate()
      : rentStart;
  }

  /** 以出账原点为锚推进周期，避免 1 月 31 日等月末日期逐期漂移。 */
  shiftBillingDate(
    masterLease: MasterLease,
    billingDate: Date,
    months: number,
  ): Date {
    const anchor = startOfDay(this.billingAnchorOn(masterLease, billingDate));
    const elapsedMonths = startOfDay(billingDate).diff(anchor, 'month');
    return anchor.add(elapsedMonths + months, 'month').toDate();
  }

  private rentStartOn(lease: MasterLease, day: Date | string) {
    return datedTermOn(
      day,
      'rentStartDate',
      dateKeyOf(this.resolveRentStart(lease)),
      activeMasterRentChanges(lease),
    );
  }

  /** 迁入前的已发生租金按合同计算，系统只从接管出账日起出单。 */
  private billingAnchorOn(lease: MasterLease, day: Date) {
    const rentStart = startOfDay(this.rentStartOn(lease, day));
    return lease.billingFromDate &&
      rentStart.isBefore(lease.billingFromDate, 'day')
      ? startOfDay(lease.billingFromDate).toDate()
      : rentStart.toDate();
  }

  nextBillingDate(lease: MasterLease, current: Date) {
    const rentStart = this.billingAnchorOn(lease, current);
    if (startOfDay(current).isBefore(rentStart, 'day')) return rentStart;
    return this.shiftBillingDate(
      lease,
      current,
      cycleMonthsOn(current, lease.rentCycle, activeMasterRentChanges(lease)),
    );
  }

  /** 当期租金覆盖到下一周期前一天，最晚到合同结束日。 */
  rentPeriod(masterLease: MasterLease, billingDate: Date) {
    const start = startOfDay(billingDate);
    const end = startOfDay(
      this.nextBillingDate(masterLease, billingDate),
    ).subtract(1, 'day');
    const leaseEnd = startOfDay(masterLease.endDate);
    return {
      start: start.toDate(),
      end: (end.isAfter(leaseEnd, 'day') ? leaseEnd : end).toDate(),
    };
  }

  /** 出账原点（billingFromDate 钳制下界）至 min(today, 结束日) 之间的全部出账日（rentStartDate 之前不产生应付） */
  getBillingDatesThrough(
    masterLease: MasterLease,
    today: Date = businessDateStart(),
  ): Date[] {
    const end = startOfDay(today).isBefore(
      startOfDay(masterLease.endDate),
      'day',
    )
      ? startOfDay(today)
      : startOfDay(masterLease.endDate);
    const dates: Date[] = [];
    const origin = startOfDay(this.resolveBillingOrigin(masterLease));
    let cursor = origin;
    while (cursor.isBefore(end, 'day') || cursor.isSame(end, 'day')) {
      if (
        !cursor.isBefore(this.rentStartOn(masterLease, cursor.toDate()), 'day')
      )
        dates.push(cursor.toDate());
      cursor = startOfDay(this.nextBillingDate(masterLease, cursor.toDate()));
    }
    return dates;
  }

  /**
   * 第 n 期（1 起计）名义租金：从基数 rentAmount 出发，按 startCycle 升序
   * 依次应用所有 startCycle ≤ n 的递增档位——RATE 档 ×(1+value)，AMOUNT 档 +value。
   */
  nominalRent(masterLease: MasterLease, periodIndex: number): number {
    return this.applyEscalations(
      masterLease.rentAmount,
      masterLease.escalations ?? [],
      periodIndex,
    );
  }

  /**
   * 某出账日的租金条目金额（§5.5 / T1 决策）：
   * 首个应付账期由 rentStartDate 决定；
   * 递增按档位阶梯（见 nominalRent）。
   */
  calculateRentAmount(masterLease: MasterLease, billingDate: Date): number {
    return this.rentAmountOn(masterLease, billingDate);
  }

  /** 取不早于约定日期且尚未出账的下一个完整周期。 */
  nextRentAmendmentDate(lease: MasterLease, requested: string) {
    let next = startOfDay(
      lease.nextBillingDate ?? this.resolveBillingOrigin(lease),
    );
    const start = startOfDay(requested);
    while (next.isBefore(start, 'day'))
      next = startOfDay(this.nextBillingDate(lease, next.toDate()));
    return dateKeyOf(next.toDate());
  }

  /** 按某一天的协议取每期租金，用于经营分摊。 */
  rentAmountOn(masterLease: MasterLease, date: Date | string) {
    return startOfDay(date).isBefore(this.rentStartOn(masterLease, date), 'day')
      ? 0
      : this.rentPriceOn(masterLease, date);
  }

  /** 递增按合同期数累计；变更后按当日适用档位和付款周期计算。 */
  private rentPriceOn(masterLease: MasterLease, date: Date | string) {
    const changes = activeMasterRentChanges(masterLease);
    const day = dateKeyOf(date);
    const tierChange = changes.findLast(
      (entry) => entry.effectiveDate <= day && entry.escalations !== undefined,
    );
    const rentChange = changes.findLast(
      (entry) => entry.effectiveDate <= day && entry.rentAmount !== undefined,
    );
    const originalMonths = CYCLE_MONTHS[masterLease.rentCycle];
    const cycleIndex = (value: Date | string) =>
      Math.floor(
        startOfDay(value).diff(startOfDay(masterLease.startDate), 'month') /
          originalMonths,
      ) + 1;
    const firstTier =
      rentChange &&
      (!tierChange || tierChange.effectiveDate < rentChange.effectiveDate)
        ? cycleIndex(rentChange.effectiveDate) + 1
        : 1;
    const tierMonths = tierChange
      ? cycleMonthsOn(tierChange.effectiveDate, masterLease.rentCycle, changes)
      : originalMonths;
    return this.applyEscalations(
      cycleRentOn(date, masterLease.rentAmount, masterLease.rentCycle, changes),
      tierChange?.escalations ?? masterLease.escalations ?? [],
      cycleIndex(date),
      firstTier,
      cycleMonthsOn(date, masterLease.rentCycle, changes) / tierMonths,
    );
  }

  private applyEscalations(
    base: number,
    tiers: MasterLeaseEscalation[],
    lastCycle: number,
    firstCycle = 1,
    amountFactor = 1,
  ) {
    let rent = base;
    for (const tier of [...tiers].sort((a, b) => a.startCycle - b.startCycle)) {
      if (tier.startCycle < firstCycle) continue;
      if (tier.startCycle > lastCycle) break;
      rent =
        tier.type === EscalationType.AMOUNT
          ? rent + tier.value * amountFactor
          : rent * (1 + tier.value);
    }
    return roundMoney(rent);
  }

  /** 按原单出账时的周期宽度计价；已退出合同只计到实际退出日。 */
  private correctedRentPeriod(
    contract: MasterLease,
    start: Date,
    months: number,
    agreements: MasterLeaseRentChangeRecord[],
  ) {
    const next = this.shiftBillingDate(contract, start, months);
    const fullDays = startOfDay(next).diff(startOfDay(start), 'day');
    const end = new Date(
      Math.min(
        startOfDay(next).subtract(1, 'day').valueOf(),
        startOfDay(
          datedTermOn<'endDate', string | null>(
            start,
            'endDate',
            dateKeyOf(contract.endDate),
            agreements,
          ) ?? contract.endDate,
        ).valueOf(),
        contract.terminatedAt
          ? startOfDay(businessToday(contract.terminatedAt)).valueOf()
          : Infinity,
      ),
    );
    const days = startOfDay(end).diff(startOfDay(start), 'day') + 1;
    const cycle = cycleMonthsOn(
      start,
      contract.rentCycle,
      activeMasterRentChanges(contract),
    );
    const period =
      days > 0
        ? {
            start,
            end,
            dueDate: this.rentDueDate(contract, start),
            amount: roundMoney(
              (((this.calculateRentAmount(contract, start) * months) / cycle) *
                days) /
                fullDays,
            ),
          }
        : undefined;
    return { next, period };
  }

  /** 重划已处理的租金期间。原单及付款先加锁，供预览与确认使用相同计算。 */
  async planRentReconciliation(
    manager: EntityManager,
    before: MasterLease,
    after: MasterLease,
  ): Promise<RentReconciliation> {
    const repo = this.expenses(manager);
    const where = {
      masterLeaseId: before.id,
      source: ExpenseSource.CONTRACT,
      status: Not(ExpenseStatus.VOID),
    };
    await repo.find({
      where,
      select: { id: true },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    const expenses = await repo.find({
      where,
      relations: { items: true, disbursements: true },
      order: { periodStart: 'ASC', id: 'ASC' },
    });
    const resolved = new Map(
      correctedMasterRentPeriods(before).map((period) => [
        period.expenseId,
        period,
      ]),
    );
    const reanchor =
      dateKeyOf(this.resolveBillingOrigin(before)) !==
      dateKeyOf(this.resolveBillingOrigin(after));
    let cursor = this.resolveBillingOrigin(after);
    const rows: RentReconciliation['rows'] = [];
    let previousCursor = this.resolveBillingOrigin(before);
    const pending =
      before.nextBillingDate && startOfDay(before.nextBillingDate);
    let mappedPending: Date | undefined;
    // 作废或历史缺单会在两个有效原单之间留下空期。沿新旧账期一起推进，保留待重出位置。
    const advance = (oldNext: Date, newNext: Date) => {
      if (!mappedPending && pending && pending.isBefore(oldNext, 'day'))
        mappedPending = startOfDay(cursor)
          .add(pending.diff(startOfDay(previousCursor), 'day'), 'day')
          .toDate();
      previousCursor = oldNext;
      cursor = newNext;
    };
    const scheduledDay = (row: Expense) =>
      resolved.get(row.id)?.scheduledStart ??
      resolved.get(row.id)?.start ??
      dateKeyOf(row.periodStart);
    const originals = expenses
      .filter((row) => !row.adjustsExpenseId)
      .sort((a, b) => scheduledDay(a).localeCompare(scheduledDay(b)));
    const agreements = activeMasterRentChanges(before);
    for (const original of originals) {
      const rent = original.items.find(
        (item) => item.category === ExpenseCategory.RENT,
      );
      if (!rent) continue;
      const revised = resolved.get(original.id);
      const oldStart = revised ? revised.start : dateKeyOf(rent.periodStart);
      const oldEnd = revised ? revised.end : dateKeyOf(rent.periodEnd);
      const booked = addMoney(
        rent.amount,
        ...expenses
          .filter((row) => row.adjustsExpenseId === original.id)
          .flatMap((row) =>
            row.items
              .filter((item) => item.category === ExpenseCategory.RENT)
              .map((item) => item.amount),
          ),
      );
      const previous =
        oldStart && oldEnd
          ? {
              start: startOfDay(oldStart).toDate(),
              end: startOfDay(oldEnd).toDate(),
              dueDate: revised?.dueDate
                ? startOfDay(revised.dueDate).toDate()
                : original.dueDate,
              amount: booked,
            }
          : undefined;
      const issuedCycle =
        before.rentCorrections?.find(
          (entry) =>
            entry.previousRentCycle &&
            entry.previousRentCycle !== entry.rentCycle &&
            new Date(entry.createdAt) >= original.createdAt,
        )?.previousRentCycle ?? before.rentCycle;
      const months = cycleMonthsOn(
        original.periodStart,
        issuedCycle,
        activeMasterRentChanges(before),
      );
      const previousStart = revised?.scheduledStart
        ? startOfDay(revised.scheduledStart).toDate()
        : (previous?.start ?? original.periodStart);
      let start = previousStart;
      if (reanchor) {
        while (startOfDay(previousCursor).isBefore(previousStart, 'day')) {
          const oldNext = this.nextBillingDate(before, previousCursor);
          if (startOfDay(oldNext).isAfter(previousStart, 'day')) break;
          advance(oldNext, this.nextBillingDate(after, cursor));
        }
        const anchor = this.billingAnchorOn(after, cursor);
        start = startOfDay(anchor).isAfter(cursor, 'day') ? anchor : cursor;
      }
      const { next, period } = this.correctedRentPeriod(
        after,
        start,
        months,
        agreements,
      );
      const prior = this.correctedRentPeriod(
        before,
        previousStart,
        months,
        agreements,
      ).period;
      const amount = addMoney(
        booked,
        period?.amount ?? 0,
        -(prior?.amount ?? 0),
      );
      const proposed = period
        ? { ...period, amount }
        : amount && previous
          ? { ...previous, amount }
          : undefined;
      rows.push({ original, previous, proposed, scheduledStart: start });
      advance(this.shiftBillingDate(before, previousStart, months), next);
    }
    if (reanchor && pending)
      cursor =
        mappedPending ??
        startOfDay(cursor)
          .add(pending.diff(startOfDay(previousCursor), 'day'), 'day')
          .toDate();
    if (!reanchor && before.nextBillingDate) cursor = before.nextBillingDate;
    return {
      cursor,
      rows,
      invoiceRevisions: expenses.map((row) => [
        row.id,
        row.updatedAt,
        row.status,
        row.paidAmount,
      ]),
    };
  }

  /** 原单保留出账事实，差额单记录金额变化，归期保存在更正历史。 */
  async applyRentReconciliation(
    manager: EntityManager,
    plan: RentReconciliation,
    reason: string,
  ) {
    const assignments: MasterLeaseRentPeriod[] = [];
    for (const { original, previous, proposed, scheduledStart } of plan.rows) {
      assignments.push({
        expenseId: original.id,
        scheduledStart: dateKeyOf(scheduledStart),
        start: proposed ? dateKeyOf(proposed.start) : undefined,
        end: proposed ? dateKeyOf(proposed.end) : undefined,
        dueDate: proposed ? dateKeyOf(proposed.dueDate) : undefined,
      });
      if ((previous?.amount ?? 0) !== (proposed?.amount ?? 0))
        await this.createPeriodDifference(
          manager,
          original,
          reason,
          previous,
          proposed,
        );
      if (
        proposed &&
        original.status === ExpenseStatus.UNPAID &&
        dateKeyOf(original.dueDate) !== dateKeyOf(proposed.dueDate)
      )
        await this.expenses(manager).update(original.id, {
          dueDate: proposed.dueDate,
        });
    }
    return assignments;
  }

  /** 差额的收付按净额办理，两行租金保留应计归期。 */
  private async createPeriodDifference(
    manager: EntityManager,
    original: Expense,
    reason: string,
    previous?: RentPeriod,
    proposed?: RentPeriod,
  ) {
    const repo = this.expenses(manager);
    const billingDate = businessDateStart();
    const expense = await repo.save(
      repo.create({
        masterLeaseId: original.masterLeaseId,
        source: ExpenseSource.CONTRACT,
        billKind: ExpenseBillKind.RENT,
        adjustsExpenseId: original.id,
        periodStart: proposed?.start ?? previous?.start ?? original.periodStart,
        billingDate,
        dueDate: proposed?.dueDate ?? billingDate,
        totalAmount: subMoney(proposed?.amount ?? 0, previous?.amount ?? 0),
        note: reason,
      }),
    );
    const items = this.expenseItems(manager);
    await items.save([
      ...(previous
        ? [
            items.create({
              expenseId: expense.id,
              category: ExpenseCategory.RENT,
              name: '原账期租金冲减',
              periodStart: previous.start,
              periodEnd: previous.end,
              amount: -previous.amount,
            }),
          ]
        : []),
      ...(proposed
        ? [
            items.create({
              expenseId: expense.id,
              category: ExpenseCategory.RENT,
              name: '更正后账期租金',
              periodStart: proposed.start,
              periodEnd: proposed.end,
              amount: proposed.amount,
            }),
          ]
        : []),
    ]);
    await this.offsetDifference(manager, original.id, expense);
  }

  /**
   * 应付出账唯一入口（定时/手动/签约/续租/退房共用）：把合同出账推进到 horizon（缺省今天）。
   * 游标主幂等：应付与游标推进同事务提交，重复调用自然空转；
   * 存在性检查仅作废回滚窗口的兜底。上界钳 endDate（到期后不再出应付）。
   * 日常调用最多补 12 期且不接受清退中的合同；forTermination 仅由终止结算传入，
   * 允许清退中的合同 并完整推进到 horizon，避免未收敛账期随合同进入终态。
   */
  async billExpensesUpTo(
    masterLeaseId: string,
    options?: {
      horizon?: Date;
      manager?: EntityManager;
      forTermination?: boolean;
    },
  ): Promise<{ expenseIds: string[] }> {
    if (!options?.manager) {
      return this.dataSource.transaction((transaction) =>
        this.billExpensesUpTo(masterLeaseId, {
          ...options,
          manager: transaction,
        }),
      );
    }
    const manager = options.manager;
    const masterLease = await manager.getRepository(MasterLease).findOne({
      where: { id: masterLeaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !masterLease ||
      !this.isExpenseBillable(masterLease, options.forTermination)
    ) {
      return { expenseIds: [] };
    }

    // 懒收养：游标为空时按出账原点初始化（billingFromDate 接管起点优先，缺省回退起收租日期），存量数据无需回填迁移
    const origin = startOfDay(this.resolveBillingOrigin(masterLease));
    const priorCursor = startOfDay(
      masterLease.nextBillingDate ?? origin.toDate(),
    );
    let cursor = priorCursor.isBefore(origin, 'day') ? origin : priorCursor;
    const state = businessContext.getStore()
      ? (
          await manager.query<{ billingLeadDays: number }[]>(
            'SELECT "billingLeadDays" FROM apartment_settings',
          )
        )[0]
      : await manager.getRepository(SystemState).findOne({
          where: { key: 'default' },
        });
    const leadDays = state?.billingLeadDays ?? DEFAULT_BILLING_LEAD_DAYS;
    const horizon = startOfDay(options?.horizon ?? businessDateStart())
      .add(leadDays, 'day')
      .toDate();
    const bound = startOfDay(this.expenseBillingBound(masterLease, horizon));

    const expenseIds: string[] = [];
    const processLimit = options.forTermination
      ? Number.POSITIVE_INFINITY
      : BILLING_CATCH_UP_LIMIT;
    let processed = 0;
    while (!cursor.isAfter(bound, 'day') && processed < processLimit) {
      const created = cursor.isBefore(
        this.rentStartOn(masterLease, cursor.toDate()),
        'day',
      )
        ? []
        : await this.createExpenseForBillingDate(
            masterLease,
            cursor.toDate(),
            manager,
          );
      const change = activeMasterRentChanges(masterLease).find(
        (entry) => entry.effectiveDate === dateKeyOf(cursor.toDate()),
      );
      if (change?.depositAmount !== undefined) {
        const depositPlan = await this.planContractDeposit(
          manager,
          masterLease,
          change.depositAmount,
        );
        const id =
          depositPlan &&
          (await this.applyContractDeposit(
            manager,
            masterLease,
            depositPlan,
            change.reason,
            cursor.toDate(),
          ));
        if (id) expenseIds.push(id);
      }
      expenseIds.push(...created);
      cursor = startOfDay(this.nextBillingDate(masterLease, cursor.toDate()));
      processed += 1;
    }
    await this.masterLeaseLifecycle.advanceBillingCursor(
      manager,
      masterLease.id,
      cursor.toDate(),
    );
    return { expenseIds };
  }

  /**
   * 生成押金应付账单（签约/激活/续租生效联动）：同合同仅一张未作废押金账单。
   *
   * 房东侧押金与首期租金分开出账（独立账单，不并入首期应付）：房东侧有免租期概念，
   * 首期应付会因免租/起收租日（rentStartDate）推后，而押金按签约时点单独缴纳，
   * 两者不是一起交的；故押金单独成账、单独付款。租客侧无免租期概念、押金与首期租金
   * 同期缴纳，才把押金并入首期账单（见应收侧 BillingEngineService.buildDepositItems）。
   *
   * amount 缺省取合同押金；续租结转已付部分时由调用方传入差额，避免重复出账。
   * 账单落库后回写总额；押金台账实收由 ExpensePaymentsService 从付款流水同步。
   */
  async createDepositExpense(
    masterLease: MasterLease,
    manager: EntityManager,
    options?: { amount?: number },
  ): Promise<Expense | null> {
    const amount = roundMoney(options?.amount ?? masterLease.depositAmount);
    if (amount <= 0) return null;
    const existing = await this.expenses(manager).findOne({
      where: {
        masterLeaseId: masterLease.id,
        source: ExpenseSource.DEPOSIT,
        status: Not(ExpenseStatus.VOID),
      },
    });
    if (existing) return existing;

    const billingDay = startOfDay(masterLease.startDate).toDate();
    const expense = await this.expenses(manager).save(
      this.expenses(manager).create({
        masterLeaseId: masterLease.id,
        source: ExpenseSource.DEPOSIT,
        totalAmount: amount,
        billingDate: billingDay,
        periodStart: billingDay,
        dueDate: billingDay,
        status: ExpenseStatus.UNPAID,
      }),
    );
    const item = await this.expenseItems(manager).save(
      this.expenseItems(manager).create({
        expenseId: expense.id,
        category: ExpenseCategory.DEPOSIT,
        name: '房东押金',
        amount,
        periodStart: startOfDay(masterLease.startDate).toDate(),
        periodEnd: startOfDay(masterLease.endDate).toDate(),
      }),
    );
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    return { ...expense, items: [item] };
  }

  /** 先比较押金台账的合同金额，已办结的退出沿用实际结算净额。 */
  async planContractDeposit(
    manager: EntityManager,
    lease: MasterLease,
    amount: number,
  ) {
    if (lease.terminatedAt) return undefined;
    const prior = await this.landlordDeposits.findByMasterLease(
      lease.id,
      manager,
    );
    if (prior?.amount === amount) return undefined;
    const repo = this.expenses(manager);
    const original = await repo.findOne({
      where: {
        masterLeaseId: lease.id,
        source: ExpenseSource.DEPOSIT,
        adjustsExpenseId: IsNull(),
        status: Not(ExpenseStatus.VOID),
      },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const delta = original
      ? subMoney(amount, prior?.amount ?? lease.depositAmount)
      : subMoney(amount, prior?.paidAmount ?? 0);
    return { original, delta, amount, paid: prior?.paidAmount ?? 0 };
  }

  /** 押金合同金额与实际付款分开维护。应付原单结清后用关联应付单记录差额。 */
  async applyContractDeposit(
    manager: EntityManager,
    lease: MasterLease,
    plan: NonNullable<
      Awaited<ReturnType<ExpenseEngineService['planContractDeposit']>>
    >,
    reason: string,
    date = businessDateStart(),
  ) {
    const { original, delta, amount } = plan;
    const repo = this.expenses(manager);
    await this.landlordDeposits.setContractAmount(lease.id, amount, manager);
    if (!delta) return undefined;
    if (!original && delta > 0) {
      const expense = await this.createDepositExpense(lease, manager, {
        amount: delta,
      });
      return expense?.id;
    }
    const row = await repo.save(
      repo.create({
        masterLeaseId: lease.id,
        source: ExpenseSource.DEPOSIT,
        adjustsExpenseId: original?.id,
        billingDate: date,
        dueDate: date,
        periodStart: date,
        totalAmount: delta,
        note: reason,
      }),
    );
    await this.expenseItems(manager).save(
      this.expenseItems(manager).create({
        expenseId: row.id,
        category: ExpenseCategory.DEPOSIT,
        name: delta > 0 ? '房东押金补差' : '房东押金冲减',
        amount: delta,
        periodStart: date,
        periodEnd: date,
        note: reason,
      }),
    );
    if (original) await this.offsetDifference(manager, original.id, row);
    else await this.paymentsService.refreshExpenseTotals(row.id, manager);
    return row.id;
  }

  /** 同一原单内先冲抵方向相反的未结余额，差额之外的现金须另行登记。 */
  private async offsetDifference(
    manager: EntityManager,
    rootId: string,
    difference: Expense,
  ) {
    const repo = this.expenses(manager);
    const family = await repo.find({
      where: [{ id: rootId }, { adjustsExpenseId: rootId }],
      order: { createdAt: 'ASC', id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    let remaining = difference.totalAmount;
    for (const prior of family) {
      if (!remaining) break;
      if (prior.id === difference.id || prior.status === ExpenseStatus.VOID)
        continue;
      const balance = expenseBalance(prior);
      if (balance * remaining >= 0) continue;
      const offset =
        Math.sign(balance) * Math.min(Math.abs(remaining), Math.abs(balance));
      remaining = addMoney(remaining, offset);
      await repo.update(prior.id, {
        settlementOffsetAmount: addMoney(prior.settlementOffsetAmount, offset),
      });
      await this.paymentsService.refreshExpenseTotals(prior.id, manager);
    }
    await repo.update(difference.id, {
      settlementOffsetAmount: subMoney(difference.totalAmount, remaining),
    });
    await this.paymentsService.refreshExpenseTotals(difference.id, manager);
  }

  /** 为生效合同补齐截至指定业务日的租金应付。 */
  async generateExpenses(today: Date, retryIds?: ReadonlySet<string>) {
    const failedIds: string[] = [];
    const masterLeases = await this.masterLeaseQueries.findEffective();
    const expenseIds: string[] = [];
    for (const masterLease of masterLeases) {
      if (retryIds && !retryIds.has(masterLease.id)) continue;
      const expenses = await runBillingTarget(
        this.dataSource,
        'PAYABLE',
        masterLease.id,
        today,
        async () => {
          const result = await this.billExpensesUpTo(masterLease.id, {
            horizon: today,
          });
          return result.expenseIds.map((expenseId) => ({ id: expenseId }));
        },
        failedIds,
      );
      expenseIds.push(...expenses.map((expense) => expense.id));
    }
    return { failedIds, masterLeaseCount: masterLeases.length, expenseIds };
  }

  failures() {
    return pendingBillingAttempts(this.dataSource, 'PAYABLE');
  }

  /** 只重试该合同，保留前次失败及本次执行的独立记录。 */
  async retryFailure(id: string) {
    const failure = (await this.failures()).find((item) => item.id === id);
    if (!failure) throw new NotFoundException('待处理失败记录不存在');
    return runBillingTarget(
      this.dataSource,
      'PAYABLE',
      failure.targetId,
      businessDateStart(),
      async () => {
        const result = await this.billExpensesUpTo(failure.targetId);
        return result.expenseIds.map((expenseId) => ({ id: expenseId }));
      },
    );
  }

  private expenses(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Expense);
  }

  private expenseItems(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(ExpenseItem);
  }

  /** 日常仅 ACTIVE/EXPIRED 可出账；终止结算显式允许清退中的合同 并完整补账。 */
  private isExpenseBillable(
    masterLease: MasterLease,
    forTermination = false,
  ): boolean {
    return (
      EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status) &&
      !masterLease.terminatedAt &&
      (!masterLease.isTerminating || forTermination)
    );
  }

  /** 应付出账上界：min(horizon, 合同结束日)（rentStartDate 之前不产生应付） */
  private expenseBillingBound(masterLease: MasterLease, horizon: Date): Date {
    const leaseEnd = startOfDay(masterLease.endDate);
    return startOfDay(horizon).isAfter(leaseEnd, 'day')
      ? leaseEnd.toDate()
      : startOfDay(horizon).toDate();
  }

  /**
   * 为指定出账日生成租金应付，已有未作废账单则跳过。
   * 合同锁定与可出账校验由 billExpensesUpTo 负责。
   * 租金账单每期独立出账，房东水电费用按账单手工登记。
   * 返回本次新建的应付 id 列表。
   */
  private async createExpenseForBillingDate(
    masterLease: MasterLease,
    billingDate: Date,
    manager: EntityManager,
  ): Promise<string[]> {
    const state = businessContext.getStore()
      ? (
          await manager.query<{ billingLeadDays: number }[]>(
            'SELECT "billingLeadDays" FROM apartment_settings',
          )
        )[0]
      : await manager.getRepository(SystemState).findOne({
          where: { key: 'default' },
        });
    const leadDays = state?.billingLeadDays ?? DEFAULT_BILLING_LEAD_DAYS;
    const billingDay = startOfDay(billingDate)
      .subtract(leadDays, 'day')
      .toDate();
    const period = this.rentPeriod(masterLease, billingDate);
    const existing = await this.hasContractRent(
      masterLease,
      startOfDay(billingDate).toDate(),
      manager,
    );
    const expenseIds: string[] = [];

    if (!existing) {
      expenseIds.push(
        ...(await this.createRentExpense(
          masterLease,
          billingDate,
          billingDay,
          period,
          manager,
        )),
      );
    }
    return expenseIds;
  }

  /**
   * 同合同同出账日已存在的周期账单种类（存在性兜底，兼容作废重出）。
   * billKind 为 null 的存量合并账单同时视为已有租金与水电，不再重出。
   */
  private async hasContractRent(
    masterLease: MasterLease,
    billingDate: Date,
    manager: EntityManager,
  ): Promise<boolean> {
    const masterLeaseId = masterLease.id;
    const periods = correctedMasterRentPeriods(masterLease);
    const mapped = periods.find(
      (period) => period.start === dateKeyOf(billingDate),
    );
    const existing = await this.expenses(manager).find({
      where: [
        ...(mapped
          ? [{ id: mapped.expenseId, status: Not(ExpenseStatus.VOID) }]
          : []),
        {
          masterLeaseId,
          periodStart: billingDate,
          source: ExpenseSource.CONTRACT,
          status: Not(ExpenseStatus.VOID),
          adjustsExpenseId: IsNull(),
          billKind: ExpenseBillKind.RENT,
        },
        {
          masterLeaseId,
          periodStart: billingDate,
          source: ExpenseSource.CONTRACT,
          status: Not(ExpenseStatus.VOID),
          adjustsExpenseId: IsNull(),
          billKind: IsNull(),
        },
        {
          masterLeaseId,
          source: ExpenseSource.CONTRACT,
          billKind: ExpenseBillKind.RENT,
          periodStart: Between(
            startOfDay(billingDate).startOf('month').toDate(),
            startOfDay(billingDate).endOf('month').toDate(),
          ),
          status: ExpenseStatus.PAID,
          adjustsExpenseId: IsNull(),
          openingPaidAmount: MoreThan(0),
        },
      ],
      select: { id: true, billKind: true },
    });
    return existing.some((row) => {
      const period = periods.find((entry) => entry.expenseId === row.id);
      return !period || period.start === dateKeyOf(billingDate);
    });
  }

  private rentDueDate(masterLease: MasterLease, day: Date) {
    return paymentDateOf(
      day,
      datedTermOn(
        day,
        'paymentDay',
        masterLease.paymentDay,
        activeMasterRentChanges(masterLease),
      ),
    );
  }

  /** 生成租金应付账单（独立付款，无应付金额时由总额回写直接结清，如全免租首期） */
  private async createRentExpense(
    masterLease: MasterLease,
    billingDate: Date,
    billingDay: Date,
    prepaid: { start: Date; end: Date; amount?: number; dueDate?: Date },
    manager: EntityManager,
  ): Promise<string[]> {
    const amount =
      prepaid.amount ??
      roundMoney(
        (this.calculateRentAmount(masterLease, billingDate) *
          (startOfDay(prepaid.end).diff(startOfDay(prepaid.start), 'day') +
            1)) /
          startOfDay(this.nextBillingDate(masterLease, billingDate)).diff(
            startOfDay(billingDate),
            'day',
          ),
      );
    const expense = await this.expenses(manager).save(
      this.expenses(manager).create({
        masterLeaseId: masterLease.id,
        source: ExpenseSource.CONTRACT,
        billKind: ExpenseBillKind.RENT,
        totalAmount: amount,
        billingDate: billingDay,
        periodStart: startOfDay(billingDate).toDate(),
        dueDate: prepaid.dueDate ?? this.rentDueDate(masterLease, billingDate),
        status: ExpenseStatus.UNPAID,
      }),
    );
    await this.expenseItems(manager).save([
      this.expenseItems(manager).create({
        expenseId: expense.id,
        category: ExpenseCategory.RENT,
        name: '整租租金',
        amount,
        periodStart: prepaid.start,
        periodEnd: prepaid.end,
      }),
    ]);
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    return [expense.id];
  }
}
