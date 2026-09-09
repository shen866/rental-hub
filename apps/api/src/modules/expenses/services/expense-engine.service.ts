import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, Not } from 'typeorm';
import { startOfUtcDay } from '../../../common/utils/date.util';
import {
  mulMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { Meter, MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments/meters.service';
import { CYCLE_MONTHS } from '../../leases/entities/lease.entity';
import {
  EscalationType,
  MasterLease,
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../../master-leases/entities/master-lease.entity';
import { MasterLeaseQueryService } from '../../master-leases/services/master-lease-query.service';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { UTILITY_ITEM_NAMES } from '../../bills/entities/bill-item.entity';
import { ExpenseItem, ExpenseCategory } from '../entities/expense-item.entity';
import { Expense, ExpenseStatus } from '../entities/expense.entity';
import {
  findReadingAtOrBefore,
  hasCompleteUtilityReadings,
  UtilityReadingsForPeriod,
} from '../../bills/services/meter-reading-lookup';
import { ExpensePaymentsService } from './expense-payments.service';

/**
 * 应付出账引擎（与应收账单引擎同构）：整租租金（免租/递增）+ 总表水电。
 * 幂等约定：同拿房合同同出账日已有未作废应付即返回，不重复出账。
 */
@Injectable()
export class ExpenseEngineService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: ExpensePaymentsService,
    private readonly masterLeaseQueries: MasterLeaseQueryService,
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
      ? startOfUtcDay(masterLease.rentStartDate).toDate()
      : startOfUtcDay(masterLease.startDate).toDate();
  }

  /** 计算某出账日的预付周期（当期租金）与后付周期（上期总表水电） */
  calculateBillingPeriods(masterLease: MasterLease, billingDate: Date) {
    const months = CYCLE_MONTHS[masterLease.rentCycle];
    const billingDay = startOfUtcDay(billingDate);
    const leaseEnd = startOfUtcDay(masterLease.endDate);
    const leaseStart = startOfUtcDay(masterLease.startDate);
    const prepaidEnd = billingDay.add(months, 'month').subtract(1, 'day');
    const postpaidStart = billingDay.subtract(months, 'month');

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

  /** 起收租日期至 min(today, 结束日) 之间的全部出账日（rentStartDate 之前不产生应付） */
  getBillingDatesThrough(
    masterLease: MasterLease,
    today: Date = new Date(),
  ): Date[] {
    const months = CYCLE_MONTHS[masterLease.rentCycle];
    const end = startOfUtcDay(today).isBefore(
      startOfUtcDay(masterLease.endDate),
      'day',
    )
      ? startOfUtcDay(today)
      : startOfUtcDay(masterLease.endDate);
    const dates: Date[] = [];
    let cursor = startOfUtcDay(this.resolveRentStart(masterLease));
    while (cursor.isBefore(end, 'day') || cursor.isSame(end, 'day')) {
      dates.push(cursor.toDate());
      cursor = cursor.add(months, 'month');
    }
    return dates;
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
    const start = startOfUtcDay(masterLease.startDate);
    const periodIndex =
      Math.floor(startOfUtcDay(billingDate).diff(start, 'month') / months) + 1;
    return this.nominalRent(masterLease, periodIndex);
  }

  /** 查找表计在指定日期或之前最近的一条读数（委托共享查询，保证口径一致） */
  private findReadingAtOrBefore(
    meterId: string,
    date: Date,
    manager?: EntityManager,
  ) {
    return findReadingAtOrBefore(this.meterReadings(manager), meterId, date);
  }

  /** 解析公寓总表及其在后付周期起止的读数 */
  private async findUtilityReadingsForPeriod(
    masterLease: MasterLease,
    periodStart: Date,
    periodEnd: Date,
    manager?: EntityManager,
  ): Promise<{
    waterMeter: Meter | null;
    powerMeter: Meter | null;
    readings: UtilityReadingsForPeriod;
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
    const readings: UtilityReadingsForPeriod = {
      previousWater: null,
      currentWater: null,
      previousPower: null,
      currentPower: null,
    };
    if (waterMeter) {
      readings.previousWater = await this.findReadingAtOrBefore(
        waterMeter.id,
        periodStart,
        manager,
      );
      readings.currentWater = await this.findReadingAtOrBefore(
        waterMeter.id,
        periodEnd,
        manager,
      );
    }
    if (powerMeter) {
      readings.previousPower = await this.findReadingAtOrBefore(
        powerMeter.id,
        periodStart,
        manager,
      );
      readings.currentPower = await this.findReadingAtOrBefore(
        powerMeter.id,
        periodEnd,
        manager,
      );
    }
    return { waterMeter, powerMeter, readings };
  }

  /** 总表水电金额：用量 × 倍率 × 合同单价（读数倒退抛 400） */
  calculateMasterUtilityAmounts(
    masterLease: MasterLease,
    waterMeter: Meter | null,
    powerMeter: Meter | null,
    readings: UtilityReadingsForPeriod,
  ): { waterAmount: number; powerAmount: number } {
    const waterUsage = mulMoney(
      subMoney(readings.currentWater!.value, readings.previousWater!.value),
      waterMeter?.multiplier ?? 1,
    );
    if (waterUsage < 0)
      throw new BadRequestException('总表水表本期读数不能小于上期读数');
    const powerUsage = mulMoney(
      subMoney(readings.currentPower!.value, readings.previousPower!.value),
      powerMeter?.multiplier ?? 1,
    );
    if (powerUsage < 0)
      throw new BadRequestException('总表电表本期读数不能小于上期读数');
    return {
      waterAmount: mulMoney(waterUsage, masterLease.waterUnitPrice),
      powerAmount: mulMoney(powerUsage, masterLease.powerUnitPrice),
    };
  }

  /**
   * 为指定出账日生成应付（幂等）：同合同同出账日已有未作废应付则直接返回。
   * 首期只有租金条目；后续账期附加上期总表水电条目，读数齐全直接算金额，否则置 PENDING 待抄表。
   */
  async generateExpenseForBillingDate(
    masterLease: MasterLease,
    billingDate: Date,
    manager?: EntityManager,
  ): Promise<Expense> {
    const { expense } = await this.createExpenseForBillingDate(
      masterLease,
      billingDate,
      manager,
    );
    return expense;
  }

  /**
   * 为指定出账日生成应付（事务内执行），编排三个步骤：
   * 幂等检查 → 组装租金条目与后付水电条目（buildPostpaidExpenseItems）→ 落库与总额回写。
   */
  private async createExpenseForBillingDate(
    masterLease: MasterLease,
    billingDate: Date,
    manager?: EntityManager,
  ): Promise<{ expense: Expense; created: boolean }> {
    const billingDay = startOfUtcDay(billingDate).toDate();
    // 已作废应付允许重新生成
    const existing = await this.expenses(manager).findOne({
      where: {
        masterLeaseId: masterLease.id,
        billingDate: billingDay,
        status: Not(ExpenseStatus.VOID),
      },
    });
    if (existing) return { expense: existing, created: false };

    const periods = this.calculateBillingPeriods(masterLease, billingDate);
    const items: Array<Partial<ExpenseItem>> = [
      {
        category: ExpenseCategory.RENT,
        name: '整租租金',
        amount: this.calculateRentAmount(masterLease, billingDate),
        periodStart: periods.prepaid.start,
        periodEnd: periods.prepaid.end,
      },
    ];

    // 出账日晚于起租日才产生上期总表水电（水电不参与免租/递增，按实际读数实算）
    const hasPostpaid = startOfUtcDay(billingDate).isAfter(
      startOfUtcDay(masterLease.startDate),
      'day',
    );
    const postpaid = hasPostpaid
      ? await this.buildPostpaidExpenseItems(masterLease, periods, manager)
      : null;
    if (postpaid) items.push(...postpaid.items);

    const expense = await this.persistExpense({
      masterLeaseId: masterLease.id,
      billingDate: billingDay,
      status: postpaid ? postpaid.status : ExpenseStatus.UNPAID,
      items,
      manager,
    });
    return { expense, created: true };
  }

  /**
   * 后付水电条目与应付状态：
   * 房东直缴 → 占位待录账（金额 0，PENDING，待人工录入房东账单金额后转 UNPAID）；
   * 抄表模式 → 读数齐全实算（UNPAID），不齐置 PENDING 待抄表，读数倒退按 0 出账待人工修正。
   */
  private async buildPostpaidExpenseItems(
    masterLease: MasterLease,
    periods: ReturnType<ExpenseEngineService['calculateBillingPeriods']>,
    manager?: EntityManager,
  ): Promise<{ items: Array<Partial<ExpenseItem>>; status: ExpenseStatus }> {
    const waterItem: Partial<ExpenseItem> = {
      category: ExpenseCategory.UTILITY,
      name: UTILITY_ITEM_NAMES.WATER,
      amount: 0,
      periodStart: periods.postpaid.start,
      periodEnd: periods.postpaid.end,
    };
    const powerItem: Partial<ExpenseItem> = {
      category: ExpenseCategory.UTILITY,
      name: UTILITY_ITEM_NAMES.POWER,
      amount: 0,
      periodStart: periods.postpaid.start,
      periodEnd: periods.postpaid.end,
    };
    if (masterLease.utilityBillingMode === UtilityBillingMode.LANDLORD_BILL) {
      return { items: [waterItem, powerItem], status: ExpenseStatus.PENDING };
    }
    const { waterMeter, powerMeter, readings } =
      await this.findUtilityReadingsForPeriod(
        masterLease,
        periods.postpaid.start,
        periods.postpaid.end,
        manager,
      );
    if (!hasCompleteUtilityReadings(readings)) {
      return { items: [waterItem, powerItem], status: ExpenseStatus.PENDING };
    }
    try {
      const { waterAmount, powerAmount } = this.calculateMasterUtilityAmounts(
        masterLease,
        waterMeter,
        powerMeter,
        readings,
      );
      waterItem.amount = waterAmount;
      powerItem.amount = powerAmount;
    } catch {
      // 读数倒退：水电按 0 出账，待人工修正
    }
    return { items: [waterItem, powerItem], status: ExpenseStatus.UNPAID };
  }

  /** 应付与条目落库，回写总额与状态（无应付金额的直接结清，如全免租首期） */
  private async persistExpense(input: {
    masterLeaseId: string;
    billingDate: Date;
    status: ExpenseStatus;
    items: Array<Partial<ExpenseItem>>;
    manager?: EntityManager;
  }): Promise<Expense> {
    const { masterLeaseId, billingDate, status, items, manager } = input;
    const expense = await this.expenses(manager).save(
      this.expenses(manager).create({
        masterLeaseId,
        billingDate,
        dueDate: billingDate,
        status,
      }),
    );
    const savedItems = await this.expenseItems(manager).save(
      items.map((item) =>
        this.expenseItems(manager).create({ ...item, expenseId: expense.id }),
      ),
    );
    await this.paymentsService.refreshExpenseTotals(expense.id, manager);
    return { ...expense, items: savedItems };
  }

  /** 为拿房合同生成应付，返回本次新生成的应付列表；仅生效（ACTIVE/EXPIRED）合同出账 */
  async generateMasterLeaseExpenses(
    masterLease: MasterLease,
    options?: { today?: Date; onlyCurrentPeriod?: boolean },
    manager?: EntityManager,
  ): Promise<Expense[]> {
    if (
      masterLease.status === MasterLeaseStatus.DRAFT ||
      masterLease.status === MasterLeaseStatus.RENEWED ||
      masterLease.status === MasterLeaseStatus.TERMINATED
    )
      return [];
    const today = options?.today ?? new Date();
    const billingDates = this.getBillingDatesThrough(masterLease, today);
    const datesToGenerate =
      options?.onlyCurrentPeriod && billingDates.length > 0
        ? [billingDates[billingDates.length - 1]]
        : billingDates;

    const generated: Expense[] = [];
    for (const billingDate of datesToGenerate) {
      const { expense, created } = await this.createExpenseForBillingDate(
        masterLease,
        billingDate,
        manager,
      );
      if (created) generated.push(expense);
    }
    return generated;
  }

  /** 生成应付入口：指定拿房合同或全部生效合同 */
  async generateExpenses(options?: {
    masterLeaseId?: string;
    today?: Date;
  }): Promise<{ masterLeaseCount: number; expenseIds: string[] }> {
    if (options?.masterLeaseId) {
      const masterLease = await this.masterLeaseQueries.findById(
        options.masterLeaseId,
      );
      if (!masterLease) throw new NotFoundException('拿房合同不存在');
      const expenses = await this.generateMasterLeaseExpenses(masterLease, {
        today: options.today,
      });
      return {
        masterLeaseCount: 1,
        expenseIds: expenses.map((expense) => expense.id),
      };
    }
    const masterLeases = await this.masterLeaseQueries.findEffective();
    const expenseIds: string[] = [];
    for (const masterLease of masterLeases) {
      const expenses = await this.generateMasterLeaseExpenses(masterLease, {
        today: options?.today,
      });
      expenseIds.push(...expenses.map((expense) => expense.id));
    }
    return { masterLeaseCount: masterLeases.length, expenseIds };
  }

  /** 按已有总表读数重算应付水电条目（PENDING→UNPAID）；读数不足或倒退时保持原状 */
  async retryExpenseBilling(
    expenseId: string,
    manager?: EntityManager,
  ): Promise<Expense> {
    // 无外部事务时自包事务：条目金额 + 状态 + 总额回写多表写同事务提交
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.retryExpenseBilling(expenseId, transaction),
      );
    }
    const expense = await this.expenses(manager).findOne({
      where: { id: expenseId },
      relations: { items: true, masterLease: true },
    });
    if (!expense) throw new NotFoundException('应付账单不存在');
    // 房东直缴：读数永不适用，直接返回（同时挡住总表抄表后的自动重试）
    if (
      expense.masterLease.utilityBillingMode ===
      UtilityBillingMode.LANDLORD_BILL
    )
      return expense;
    const waterItem = expense.items.find(
      (item) =>
        item.category === ExpenseCategory.UTILITY &&
        item.name === UTILITY_ITEM_NAMES.WATER,
    );
    const powerItem = expense.items.find(
      (item) =>
        item.category === ExpenseCategory.UTILITY &&
        item.name === UTILITY_ITEM_NAMES.POWER,
    );
    if (!waterItem || !powerItem) return expense;

    const { waterMeter, powerMeter, readings } =
      await this.findUtilityReadingsForPeriod(
        expense.masterLease,
        waterItem.periodStart,
        waterItem.periodEnd,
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
    } catch {
      return expense;
    }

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
    return this.expenses(manager).findOne({
      where: { id: expense.id },
      relations: { items: true },
    }) as Promise<Expense>;
  }
}
