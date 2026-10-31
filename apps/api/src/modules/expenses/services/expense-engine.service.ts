import {
  businessDateStart,
  startOfDay,
  monthOf,
  monthShift,
  monthKeyOf,
} from '../../../common/utils/date.util';
import {
  hasCompleteUtilityReadings,
  findTenancyReadingAtMonth,
  type UtilityReadings,
} from '../../../common/utils/meter-readings';
import type { RequiredReadingMonth } from '../../../common/utils/reading-task-status';
import {
  runBillingTarget,
  pendingBillingAttempts,
} from '../../../common/utils/billing-attempt';
import { billingValue, utilityAmount } from '../../bills';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, IsNull, Not } from 'typeorm';
import { roundMoney } from '../../../common/utils/money.util';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { CYCLE_MONTHS } from '../../leases/entities/lease.entity';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  EscalationType,
  MasterLease,
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import {
  MasterLeaseLifecycleService,
  MasterLeaseQueryService,
} from '../../master-leases';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { ExpenseAudit } from '../entities/expense-audit.entity';
import { ExpenseItem, ExpenseCategory } from '../entities/expense-item.entity';
import {
  Expense,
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

/**
 * 应付出账引擎（与应收账单引擎同构）：整租租金（免租/递增）+ 总表水电。
 * 幂等约定：同拿房合同同出账日已有未作废应付即返回，不重复出账。
 */
@Injectable()
export class ExpenseEngineService {
  private readonly logger = new Logger(ExpenseEngineService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: ExpensePaymentsService,
    private readonly masterLeaseQueries: MasterLeaseQueryService,
    private readonly masterLeaseLifecycle: MasterLeaseLifecycleService,
    private readonly metersService: MetersService,
  ) {}

  private expenses(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Expense);
  }

  private expenseItems(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(ExpenseItem);
  }

  private meterReadings(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(MeterReading);
  }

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
    const anchor = startOfDay(this.resolveBillingOrigin(masterLease));
    const elapsedMonths = startOfDay(billingDate).diff(anchor, 'month');
    return anchor.add(elapsedMonths + months, 'month').toDate();
  }

  /** 计算某出账日的预付周期（当期租金）与后付周期（上期总表水电） */
  calculateBillingPeriods(masterLease: MasterLease, billingDate: Date) {
    const months = CYCLE_MONTHS[masterLease.rentCycle];
    const billingDay = startOfDay(billingDate);
    const leaseEnd = startOfDay(masterLease.endDate);
    const leaseStart = startOfDay(masterLease.startDate);
    const prepaidEnd = billingDay.add(months, 'month').subtract(1, 'day');
    const postpaidStart = startOfDay(
      this.shiftBillingDate(masterLease, billingDate, -months),
    );

    return {
      prepaid: {
        start: billingDay.toDate(),
        end: (prepaidEnd.isAfter(leaseEnd, 'day')
          ? leaseEnd
          : prepaidEnd
        ).toDate(),
      },
      postpaid: {
        start: (postpaidStart.isBefore(leaseStart, 'day')
          ? leaseStart
          : postpaidStart
        ).toDate(),
        end: billingDay.subtract(1, 'day').toDate(),
      },
    };
  }

  /** 出账原点（billingFromDate 钳制下界）至 min(today, 结束日) 之间的全部出账日（rentStartDate 之前不产生应付） */
  getBillingDatesThrough(
    masterLease: MasterLease,
    today: Date = businessDateStart(),
  ): Date[] {
    const months = CYCLE_MONTHS[masterLease.rentCycle];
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
      dates.push(cursor.toDate());
      cursor = startOfDay(
        this.shiftBillingDate(masterLease, cursor.toDate(), months),
      );
    }
    return dates;
  }

  /**
   * 截至 horizon 的全部应抄月份：对每个有后付总表水电的出账日取其「本期 + 上期」月份。
   * 出账原点（首个出账日）是否有后付水电与 createExpenseForBillingDate 同口径；
   * 同月只保留最早到期的一条。
   */
  getRequiredReadingMonths(
    masterLease: MasterLease,
    horizon?: Date,
  ): RequiredReadingMonth[] {
    const months = CYCLE_MONTHS[masterLease.rentCycle];
    const first = startOfDay(this.resolveBillingOrigin(masterLease));
    const billingOrigin =
      masterLease.billingFromDate &&
      startOfDay(masterLease.billingFromDate).isAfter(
        startOfDay(masterLease.startDate),
        'day',
      )
        ? startOfDay(masterLease.billingFromDate)
        : startOfDay(masterLease.startDate);
    const firstHasPostpaid = first.isAfter(billingOrigin, 'day');
    const initialMonth = firstHasPostpaid
      ? monthShift(monthOf(first.toDate()), -months)
      : monthOf(first.toDate());
    const byMonth = new Map<string, RequiredReadingMonth>();
    byMonth.set(monthKeyOf(initialMonth), {
      month: initialMonth,
      billingDate: first.toDate(),
    });
    for (const date of this.getBillingDatesThrough(masterLease, horizon)) {
      if (!startOfDay(date).isAfter(billingOrigin, 'day')) continue;
      const current = monthOf(date);
      for (const month of [monthShift(current, -months), current]) {
        const key = monthKeyOf(month);
        if (!byMonth.has(key)) byMonth.set(key, { month, billingDate: date });
      }
    }
    return [...byMonth.values()].sort(
      (a, b) => a.month.getTime() - b.month.getTime(),
    );
  }

  /**
   * 第 n 期（1 起计）名义租金：从基数 rentAmount 出发，按 startCycle 升序
   * 依次应用所有 startCycle ≤ n 的递增档位——RATE 档 ×(1+value)，AMOUNT 档 +value。
   */
  nominalRent(masterLease: MasterLease, periodIndex: number): number {
    let rent = masterLease.rentAmount;
    const tiers = [...(masterLease.escalations ?? [])].sort(
      (a, b) => a.startCycle - b.startCycle,
    );
    for (const tier of tiers) {
      if (tier.startCycle > periodIndex) break;
      rent =
        tier.type === EscalationType.AMOUNT
          ? rent + tier.value
          : rent * (1 + tier.value);
    }
    return roundMoney(rent);
  }

  /**
   * 某出账日的租金条目金额（§5.5 / T1 决策）：
   * 免租不参与计费（freeRentDays 仅展示/追溯），首个应付账期由 rentStartDate 决定；
   * 递增按档位阶梯（见 nominalRent）。
   */
  calculateRentAmount(masterLease: MasterLease, billingDate: Date): number {
    const months = CYCLE_MONTHS[masterLease.rentCycle];
    const start = startOfDay(masterLease.startDate);
    const periodIndex =
      Math.floor(startOfDay(billingDate).diff(start, 'month') / months) + 1;
    return this.nominalRent(masterLease, periodIndex);
  }

  /**
   * 解析公寓总表及其出账读数：本期 = 出账日所在月的读数，上期 = 前推一个付款周期
   * （N 个月）的读数，均限本拿房合同归属。
   */
  private async findMasterUtilityReadings(
    masterLease: MasterLease,
    billingDate: Date,
    manager?: EntityManager,
  ): Promise<{
    waterMeter: Meter | null;
    powerMeter: Meter | null;
    readings: UtilityReadings;
  }> {
    const waterMeter = await this.metersService.findApartmentMeter(
      masterLease.apartmentId,
      MeterType.WATER,
      manager,
    );
    const powerMeter = await this.metersService.findApartmentMeter(
      masterLease.apartmentId,
      MeterType.POWER,
      manager,
    );
    const months = CYCLE_MONTHS[masterLease.rentCycle];
    const currentMonth = monthOf(billingDate);
    const previousMonth = monthShift(currentMonth, -months);
    const tenancy = { masterLeaseId: masterLease.id };
    const readings: UtilityReadings = {
      previousWater: null,
      currentWater: null,
      previousPower: null,
      currentPower: null,
    };
    if (waterMeter) {
      readings.previousWater = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        waterMeter.id,
        previousMonth,
        tenancy,
      );
      readings.currentWater = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        waterMeter.id,
        currentMonth,
        tenancy,
      );
    }
    if (powerMeter) {
      readings.previousPower = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        powerMeter.id,
        previousMonth,
        tenancy,
      );
      readings.currentPower = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        powerMeter.id,
        currentMonth,
        tenancy,
      );
    }
    return { waterMeter, powerMeter, readings };
  }

  /** 总表水电金额：衔接后的读数差 × 合同单价（读数倒退抛 400） */
  calculateMasterUtilityAmounts(
    masterLease: MasterLease,
    _waterMeter: Meter | null,
    _powerMeter: Meter | null,
    readings: UtilityReadings,
  ): { waterAmount: number; powerAmount: number } {
    return {
      waterAmount: utilityAmount(
        billingValue(readings.previousWater!),
        billingValue(readings.currentWater!),
        masterLease.waterUnitPrice,
      ),
      powerAmount: utilityAmount(
        billingValue(readings.previousPower!),
        billingValue(readings.currentPower!),
        masterLease.powerUnitPrice,
      ),
    };
  }

  /**
   * 应付出账唯一入口（定时/手动/签约/续租/退房共用）：把合同出账推进到 horizon（缺省今天）。
   * 游标主幂等：应付与游标推进同事务提交，重复调用自然空转；
   * 存在性检查仅作废回滚窗口的兜底。上界钳 endDate（到期后不再出应付）。
   * 日常调用最多补 12 期且不接受 TERMINATING；forTermination 仅由终止结算传入，
   * 允许 TERMINATING 并完整推进到 horizon，避免未收敛账期随合同进入终态。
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
    let cursor = startOfDay(
      masterLease.nextBillingDate ?? this.resolveBillingOrigin(masterLease),
    );
    const state = await manager.getRepository(SystemState).findOne({
      where: { key: 'default' },
    });
    const leadDays = state?.billingLeadDays ?? DEFAULT_BILLING_LEAD_DAYS;
    const horizon = startOfDay(options?.horizon ?? businessDateStart())
      .add(leadDays, 'day')
      .toDate();
    const bound = startOfDay(this.expenseBillingBound(masterLease, horizon));
    const months = CYCLE_MONTHS[masterLease.rentCycle];

    const expenseIds: string[] = [];
    const processLimit = options.forTermination
      ? Number.POSITIVE_INFINITY
      : BILLING_CATCH_UP_LIMIT;
    let processed = 0;
    while (!cursor.isAfter(bound, 'day') && processed < processLimit) {
      const created = await this.createExpenseForBillingDate(
        masterLease,
        cursor.toDate(),
        manager,
      );
      expenseIds.push(...created);
      cursor = startOfDay(
        this.shiftBillingDate(masterLease, cursor.toDate(), months),
      );
      processed += 1;
    }
    await this.masterLeaseLifecycle.advanceBillingCursor(
      manager,
      masterLease.id,
      cursor.toDate(),
    );
    return { expenseIds };
  }

  /** 日常仅 ACTIVE/EXPIRED 可出账；终止结算显式允许 TERMINATING 并完整补账。 */
  private isExpenseBillable(
    masterLease: MasterLease,
    forTermination = false,
  ): boolean {
    return (
      EFFECTIVE_MASTER_LEASE_STATUSES.includes(masterLease.status) ||
      (forTermination && masterLease.status === MasterLeaseStatus.TERMINATING)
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
   * 为指定出账日生成应付（存在性兜底）：租金与水电各一张独立账单，
   * 同合同同出账日同种类已有未作废应付则跳过。
   * 合同锁定与可出账校验由 billExpensesUpTo 负责。
   * 租金账单每期必出，独立于水电——水电待抄表不再阻塞租金付款；
   * 首期无水电，后续账期附加上期总表水电条目，读数齐全直接算金额，否则置 PENDING 待抄表。
   * 返回本次新建的应付 id 列表。
   */
  private async createExpenseForBillingDate(
    masterLease: MasterLease,
    billingDate: Date,
    manager: EntityManager,
  ): Promise<string[]> {
    const state = await manager.getRepository(SystemState).findOne({
      where: { key: 'default' },
    });
    const leadDays = state?.billingLeadDays ?? DEFAULT_BILLING_LEAD_DAYS;
    const billingDay = startOfDay(billingDate)
      .subtract(leadDays, 'day')
      .toDate();
    const periods = this.calculateBillingPeriods(masterLease, billingDate);
    const existing = await this.findExistingContractKinds(
      masterLease.id,
      startOfDay(billingDate).toDate(),
      manager,
    );
    const expenseIds: string[] = [];

    if (!existing.rent) {
      expenseIds.push(
        ...(await this.createRentExpense(
          masterLease,
          billingDate,
          billingDay,
          periods.prepaid,
          manager,
        )),
      );
    }
    if (
      this.hasPostpaidUtility(masterLease, billingDate) &&
      !existing.utility
    ) {
      expenseIds.push(
        ...(await this.createUtilityExpense(
          masterLease,
          billingDate,
          billingDay,
          periods.postpaid,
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
  private async findExistingContractKinds(
    masterLeaseId: string,
    billingDate: Date,
    manager: EntityManager,
  ): Promise<{ rent: boolean; utility: boolean }> {
    const existing = await this.expenses(manager).find({
      where: [
        {
          masterLeaseId,
          periodStart: billingDate,
          source: ExpenseSource.CONTRACT,
          status: Not(ExpenseStatus.VOID),
          billKind: ExpenseBillKind.RENT,
        },
        {
          masterLeaseId,
          periodStart: billingDate,
          source: ExpenseSource.CONTRACT,
          status: Not(ExpenseStatus.VOID),
          billKind: ExpenseBillKind.UTILITY,
        },
        {
          masterLeaseId,
          periodStart: billingDate,
          source: ExpenseSource.CONTRACT,
          status: Not(ExpenseStatus.VOID),
          billKind: IsNull(),
        },
      ],
      select: { id: true, billKind: true },
    });
    const result = { rent: false, utility: false };
    for (const expense of existing) {
      if (expense.billKind === ExpenseBillKind.RENT) result.rent = true;
      else if (expense.billKind === ExpenseBillKind.UTILITY)
        result.utility = true;
      else {
        result.rent = true;
        result.utility = true;
      }
    }
    return result;
  }

  /** 出账日晚于出账原点（起租日与接管起点 billingFromDate 的较大者）才有上期总表水电 */
  private hasPostpaidUtility(
    masterLease: MasterLease,
    billingDate: Date,
  ): boolean {
    const billingOrigin =
      masterLease.billingFromDate &&
      startOfDay(masterLease.billingFromDate).isAfter(
        startOfDay(masterLease.startDate),
        'day',
      )
        ? masterLease.billingFromDate
        : masterLease.startDate;
    return startOfDay(billingDate).isAfter(startOfDay(billingOrigin), 'day');
  }

  /** 生成租金应付账单（独立付款，无应付金额时由总额回写直接结清，如全免租首期） */
  private async createRentExpense(
    masterLease: MasterLease,
    billingDate: Date,
    billingDay: Date,
    prepaid: { start: Date; end: Date },
    manager: EntityManager,
  ): Promise<string[]> {
    const expense = await this.expenses(manager).save(
      this.expenses(manager).create({
        masterLeaseId: masterLease.id,
        source: ExpenseSource.CONTRACT,
        billKind: ExpenseBillKind.RENT,
        billingDate: billingDay,
        periodStart: startOfDay(billingDate).toDate(),
        dueDate: paymentDateOf(billingDate, masterLease.paymentDay),
        status: ExpenseStatus.UNPAID,
      }),
    );
    await this.expenseItems(manager).save([
      this.expenseItems(manager).create({
        expenseId: expense.id,
        category: ExpenseCategory.RENT,
        name: '整租租金',
        amount: this.calculateRentAmount(masterLease, billingDate),
        periodStart: prepaid.start,
        periodEnd: prepaid.end,
      }),
    ]);
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    return [expense.id];
  }

  /**
   * 生成上期总表水电应付账单（水/电两条目，独立付款）。
   * 读数齐全直接算金额置 UNPAID；房东直缴或读数不足置 PENDING 待补齐。
   */
  private async createUtilityExpense(
    masterLease: MasterLease,
    billingDate: Date,
    billingDay: Date,
    postpaid: { start: Date; end: Date },
    manager: EntityManager,
  ): Promise<string[]> {
    const waterItem: Partial<ExpenseItem> = {
      category: ExpenseCategory.UTILITY,
      name: '水费',
      amount: 0,
      periodStart: postpaid.start,
      periodEnd: postpaid.end,
    };
    const powerItem: Partial<ExpenseItem> = {
      category: ExpenseCategory.UTILITY,
      name: '电费',
      amount: 0,
      periodStart: postpaid.start,
      periodEnd: postpaid.end,
    };
    let status = ExpenseStatus.UNPAID;
    if (masterLease.utilityBillingMode === UtilityBillingMode.LANDLORD_BILL) {
      // 房东直缴：占位待录账，水电条目金额 0，待人工录入房东账单金额后转 UNPAID
      status = ExpenseStatus.PENDING;
    } else {
      const { waterMeter, powerMeter, readings } =
        await this.findMasterUtilityReadings(masterLease, billingDate, manager);
      if (!hasCompleteUtilityReadings(readings)) {
        // 读数不足：仍出账但标记待抄表
        status = ExpenseStatus.PENDING;
      } else {
        try {
          const { waterAmount, powerAmount } =
            this.calculateMasterUtilityAmounts(
              masterLease,
              waterMeter,
              powerMeter,
              readings,
            );
          waterItem.amount = waterAmount;
          powerItem.amount = powerAmount;
        } catch (error) {
          // 读数倒退：水电按 0 出账，待人工修正
          this.logger.warn(
            `拿房合同 ${masterLease.id} 后付账期 ${postpaid.start.toISOString().slice(0, 10)}~${postpaid.end.toISOString().slice(0, 10)} 总表水电读数倒退，按 0 出账待人工修正`,
            error as Error,
          );
        }
      }
    }

    const expense = await this.expenses(manager).save(
      this.expenses(manager).create({
        masterLeaseId: masterLease.id,
        source: ExpenseSource.CONTRACT,
        billKind: ExpenseBillKind.UTILITY,
        billingDate: billingDay,
        periodStart: startOfDay(billingDate).toDate(),
        dueDate: paymentDateOf(billingDate, masterLease.paymentDay),
        status,
      }),
    );
    await this.expenseItems(manager).save(
      [waterItem, powerItem].map((item) =>
        this.expenseItems(manager).create({ ...item, expenseId: expense.id }),
      ),
    );
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    return [expense.id];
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
        name: '付房东押金',
        amount,
        periodStart: startOfDay(masterLease.startDate).toDate(),
        periodEnd: startOfDay(masterLease.endDate).toDate(),
      }),
    );
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    return { ...expense, items: [item] };
  }

  /** 生成应付入口：指定拿房合同或全部生效合同 */
  async generateExpenses(options?: {
    masterLeaseId?: string;
    today?: Date;
  }): Promise<{ masterLeaseCount: number; expenseIds: string[] }> {
    if (options?.masterLeaseId) {
      const { expenseIds } = await this.billExpensesUpTo(
        options.masterLeaseId,
        {
          horizon: options.today,
        },
      );
      return { masterLeaseCount: 1, expenseIds };
    }
    const masterLeases = await this.masterLeaseQueries.findEffective();
    const expenseIds: string[] = [];
    for (const masterLease of masterLeases) {
      const expenses = await runBillingTarget(
        this.dataSource,
        'PAYABLE',
        masterLease.id,
        options?.today ?? businessDateStart(),
        async () => {
          const result = await this.billExpensesUpTo(masterLease.id, {
            horizon: options?.today,
          });
          return result.expenseIds.map((expenseId) => ({ id: expenseId }));
        },
      );
      expenseIds.push(...expenses.map((expense) => expense.id));
    }
    return { masterLeaseCount: masterLeases.length, expenseIds };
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
      new Date(),
      async () => {
        const result = await this.billExpensesUpTo(failure.targetId);
        return result.expenseIds.map((expenseId) => ({ id: expenseId }));
      },
    );
  }

  /** 按已有总表读数重算应付水电；读数更正允许重算已付款账单并保留追回审计。 */
  async retryExpenseBilling(
    expenseId: string,
    manager?: EntityManager,
    correction?: { reason: string; userId: string },
  ): Promise<Expense> {
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.retryExpenseBilling(expenseId, transaction, correction),
      );
    }
    await this.expenses(manager).findOne({
      where: { id: expenseId },
      lock: { mode: 'pessimistic_write' },
    });
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId },
      relations: { items: true, masterLease: true, disbursements: true },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    if (expense.status === ExpenseStatus.VOID)
      throw new BadRequestException('已作废应付不能重新计费');
    if (expense.paidAmount > 0 && !correction)
      throw new BadRequestException('已有付款的应付不能直接重算金额');
    if (expense.source === ExpenseSource.MANUAL || !expense.masterLease)
      throw new BadRequestException('手工支出不参与周期重算');
    if (
      expense.masterLease.utilityBillingMode ===
      UtilityBillingMode.LANDLORD_BILL
    )
      return expense;
    const waterItem = expense.items.find(
      (item) =>
        item.category === ExpenseCategory.UTILITY && item.name === '水费',
    );
    const powerItem = expense.items.find(
      (item) =>
        item.category === ExpenseCategory.UTILITY && item.name === '电费',
    );
    if (!waterItem || !powerItem) return expense;

    const { waterMeter, powerMeter, readings } =
      await this.findMasterUtilityReadings(
        expense.masterLease,
        expense.billingDate,
        manager,
      );
    if (!hasCompleteUtilityReadings(readings)) return expense;

    let amounts: { waterAmount: number; powerAmount: number };
    try {
      amounts = this.calculateMasterUtilityAmounts(
        expense.masterLease,
        waterMeter,
        powerMeter,
        readings,
      );
    } catch (error) {
      this.logger.warn(
        `应付账单 ${expense.id}（拿房合同 ${expense.masterLeaseId}）总表水电读数倒退，重算中止保持原状待人工修正`,
        error as Error,
      );
      return expense;
    }
    const amountsChanged =
      waterItem.amount !== amounts.waterAmount ||
      powerItem.amount !== amounts.powerAmount;

    await this.expenseItems(manager).update(waterItem.id, {
      amount: amounts.waterAmount,
    });
    await this.expenseItems(manager).update(powerItem.id, {
      amount: amounts.powerAmount,
    });
    await this.expenses(manager).update(expense.id, {
      status: ExpenseStatus.UNPAID,
    });
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    const updated = (await this.expenses(manager).findOne({
      where: { id: expense.id },
      relations: { items: true, disbursements: true },
    })) as Expense;

    if (correction && amountsChanged)
      await manager.getRepository(ExpenseAudit).save({
        expenseId: expense.id,
        operatorId: correction.userId,
        action: 'READING_CORRECTION',
        reason: correction.reason,
        before: expenseSnapshot(expense),
        after: expenseSnapshot(updated),
      });
    return updated;
  }

  /** 更正后按固定顺序重算合同全部水电应付，返回变更账单与待追回账单。 */
  async recalculateMasterLeaseUtilityExpenses(
    masterLeaseId: string,
    manager: EntityManager,
    correction: { reason: string; userId: string },
  ): Promise<{
    recalculatedExpenseIds: string[];
    recoveryRequiredExpenseIds: string[];
  }> {
    const candidates = await this.expenses(manager).find({
      where: {
        masterLeaseId,
        source: ExpenseSource.CONTRACT,
        status: Not(ExpenseStatus.VOID),
      },
      relations: { items: true, disbursements: true },
      order: { billingDate: 'ASC', id: 'ASC' },
    });
    const recalculatedExpenseIds: string[] = [];
    const recoveryRequiredExpenseIds: string[] = [];
    for (const candidate of candidates) {
      if (
        !candidate.items.some(
          (item) => item.category === ExpenseCategory.UTILITY,
        )
      )
        continue;
      const before = utilitySnapshot(candidate.items);
      const updated = await this.retryExpenseBilling(
        candidate.id,
        manager,
        correction,
      );
      const after = utilitySnapshot(updated.items);
      if (before.water !== after.water || before.power !== after.power)
        recalculatedExpenseIds.push(candidate.id);
      if (updated.status === ExpenseStatus.REFUND_PENDING)
        recoveryRequiredExpenseIds.push(candidate.id);
    }
    return { recalculatedExpenseIds, recoveryRequiredExpenseIds };
  }
}

const utilitySnapshot = (items: ExpenseItem[]) => ({
  water:
    items.find(
      (item) =>
        item.category === ExpenseCategory.UTILITY && item.name === '水费',
    )?.amount ?? 0,
  power:
    items.find(
      (item) =>
        item.category === ExpenseCategory.UTILITY && item.name === '电费',
    )?.amount ?? 0,
});

const expenseSnapshot = (expense: Expense): Record<string, unknown> => ({
  status: expense.status,
  totalAmount: expense.totalAmount,
  paidAmount: expense.paidAmount,
  revision: expense.revision,
  items: expense.items ?? [],
  disbursements: expense.disbursements ?? [],
});
