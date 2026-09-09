import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, Not } from 'typeorm';
import { startOfUtcDay } from '../../../common/utils/date.util';
import { mulMoney, subMoney } from '../../../common/utils/money.util';
import { MetersService } from '../../apartments/meters.service';
import { Deposit, DepositType } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { FeeType } from '../../leases/entities/lease-fee.entity';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import {
  BillCategory,
  BillItem,
  UTILITY_ITEM_NAMES,
} from '../entities/bill-item.entity';
import { MeterReading, MeterType } from '../entities/meter-reading.entity';
import {
  findReadingAtOrBefore,
  hasCompleteUtilityReadings,
  upsertMeterReading,
  UtilityReadingsForPeriod,
} from './meter-reading-lookup';
import { PaymentsService } from './payments.service';

/** 水电用量入参 */
export type UtilityReadingInput = {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
};

type UtilityAmountInput = UtilityReadingInput & {
  waterUnitPrice: number;
  powerUnitPrice: number;
};

/** 分别计算水费与电费（读数倒退时抛 400） */
export const calculateUtilityLineAmounts = (input: UtilityAmountInput) => {
  const waterUsage = subMoney(input.currentWater, input.previousWater);
  if (waterUsage < 0)
    throw new BadRequestException('水表本期读数不能小于上期读数');
  const powerUsage = subMoney(input.currentPower, input.previousPower);
  if (powerUsage < 0)
    throw new BadRequestException('电表本期读数不能小于上期读数');
  return {
    waterAmount: mulMoney(waterUsage, input.waterUnitPrice),
    powerAmount: mulMoney(powerUsage, input.powerUnitPrice),
  };
};

/** 账期计算与账单生成引擎（供 leases 模块复用，多表写操作可传外部事务） */
@Injectable()
export class BillingEngineService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly depositService: DepositService,
    private readonly metersService: MetersService,
    private readonly outbox: OutboxPublisher,
  ) {}

  private bills(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Bill);
  }

  private billItems(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(BillItem);
  }

  private meterReadings(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(MeterReading);
  }

  /** 计算某出账日的预付周期（当期租金/费用）与后付周期（上期水电）；EXPIRED 占用中的租约不再钳到结束日 */
  calculateBillingPeriods(lease: Lease, billingDate: Date) {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const billingDay = startOfUtcDay(billingDate);
    const leaseEnd = startOfUtcDay(lease.endDate);
    const leaseStart = startOfUtcDay(lease.startDate);
    const prepaidEnd = billingDay.add(months, 'month').subtract(1, 'day');
    const postpaidStart = billingDay.subtract(months, 'month');
    // 到期未退继续占用：账期按正常周期延续（占用费），不再钳到 endDate
    const clampToLeaseEnd = lease.status !== LeaseStatus.EXPIRED;

    return {
      prepaid: {
        start: billingDay.toDate(),
        end: (clampToLeaseEnd && prepaidEnd.isAfter(leaseEnd, 'day')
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

  /** 租约开始日至出账上界之间的全部出账日；EXPIRED 占用中的租约上界为 today（不钳 endDate，出账到退租为止） */
  getBillingDatesThrough(lease: Lease, today: Date = new Date()): Date[] {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const end =
      lease.status === LeaseStatus.EXPIRED ||
      startOfUtcDay(today).isBefore(startOfUtcDay(lease.endDate), 'day')
        ? startOfUtcDay(today)
        : startOfUtcDay(lease.endDate);
    const dates: Date[] = [];
    let cursor = startOfUtcDay(lease.startDate);
    while (cursor.isBefore(end, 'day') || cursor.isSame(end, 'day')) {
      dates.push(cursor.toDate());
      cursor = cursor.add(months, 'month');
    }
    return dates;
  }

  /** 下次出账日：第一个 ≥ today 的出账日（无则 null），供抄表预告复用 */
  getNextBillingDate(lease: Lease, today: Date = new Date()): Date | null {
    // 推算上界前移一个付款周期，保证序列中必含下一个 ≥ today 的出账日
    const months = CYCLE_MONTHS[lease.rentCycle];
    const horizon = startOfUtcDay(today).add(months, 'month').toDate();
    const dates = this.getBillingDatesThrough(lease, horizon);
    const next = dates.find(
      (date) => !startOfUtcDay(date).isBefore(startOfUtcDay(today), 'day'),
    );
    return next ?? null;
  }

  /** 指定出账日的后付周期水电读数是否齐全（齐全则出账当天可直接 UNPAID）；首期无后付周期视为齐全 */
  async hasCompleteReadingsForBillingDate(
    lease: Lease,
    billingDate: Date,
  ): Promise<boolean> {
    if (
      startOfUtcDay(billingDate).isSame(startOfUtcDay(lease.startDate), 'day')
    )
      return true;
    const periods = this.calculateBillingPeriods(lease, billingDate);
    const readings = await this.findUtilityReadingsForPeriod(
      lease.roomId,
      periods.postpaid.start,
      periods.postpaid.end,
    );
    return hasCompleteUtilityReadings(readings);
  }

  /** 查找表计在指定日期或之前最近的一条读数（委托共享查询，保证口径一致） */
  private findReadingAtOrBefore(
    meterId: string,
    date: Date,
    manager?: EntityManager,
  ) {
    return findReadingAtOrBefore(this.meterReadings(manager), meterId, date);
  }

  /** 查询后付周期起止的水电读数（按房间解析分表，向后对齐取读数） */
  private async findUtilityReadingsForPeriod(
    roomId: string,
    periodStart: Date,
    periodEnd: Date,
    manager?: EntityManager,
  ): Promise<UtilityReadingsForPeriod> {
    const result: UtilityReadingsForPeriod = {
      previousWater: null,
      currentWater: null,
      previousPower: null,
      currentPower: null,
    };
    const waterMeter = await this.metersService.findRoomMeter(
      roomId,
      MeterType.WATER,
      manager,
    );
    const powerMeter = await this.metersService.findRoomMeter(
      roomId,
      MeterType.POWER,
      manager,
    );
    if (waterMeter) {
      result.previousWater = await this.findReadingAtOrBefore(
        waterMeter.id,
        periodStart,
        manager,
      );
      result.currentWater = await this.findReadingAtOrBefore(
        waterMeter.id,
        periodEnd,
        manager,
      );
    }
    if (powerMeter) {
      result.previousPower = await this.findReadingAtOrBefore(
        powerMeter.id,
        periodStart,
        manager,
      );
      result.currentPower = await this.findReadingAtOrBefore(
        powerMeter.id,
        periodEnd,
        manager,
      );
    }
    return result;
  }

  /**
   * 为指定出账日生成账单（幂等）：同租约同出账日已有未作废且含非押金条目的账单则直接返回。
   * 首期只有预付条目；后续账期附加上期水电条目，读数齐全直接算金额，否则置 PENDING 待抄表。
   * 当 skipIfIncomplete 为 true 时，读数不足的后续账期直接跳过（不生成 PENDING 账单）。
   */
  async generateBillForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager?: EntityManager,
    skipIfIncomplete = false,
  ): Promise<Bill | null> {
    const { bill } = await this.createBillForBillingDate(
      lease,
      billingDate,
      manager,
      skipIfIncomplete,
    );
    return bill;
  }

  /**
   * 为指定出账日出账（事务内执行），编排四个步骤：
   * 幂等检查（findExistingBillForDate）→ 组装预付条目（buildPrepaidItems）→
   * 组装后付水电条目（buildPostpaidItems）→ 落库与事件发布（persistBill）。
   */
  private async createBillForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager?: EntityManager,
    skipIfIncomplete = false,
  ): Promise<{ bill: Bill | null; created: boolean }> {
    // 无外部事务时自包事务：账单 + Outbox 事件同事务提交（ADR-002「事件不丢」）
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.createBillForBillingDate(
          lease,
          billingDate,
          transaction,
          skipIfIncomplete,
        ),
      );
    }
    const billingDay = startOfUtcDay(billingDate).toDate();
    const existing = await this.findExistingBillForDate(
      lease.id,
      billingDay,
      manager,
    );
    if (existing) return { bill: existing, created: false };

    const periods = this.calculateBillingPeriods(lease, billingDate);
    const isFirstPeriod = startOfUtcDay(billingDate).isSame(
      startOfUtcDay(lease.startDate),
      'day',
    );
    // 非首期才附加上期水电条目；skipIfIncomplete 时读数不足直接跳过该账期
    const postpaid = isFirstPeriod
      ? null
      : await this.buildPostpaidItems(lease, periods, manager);
    if (postpaid && skipIfIncomplete && !postpaid.complete) {
      return { bill: null, created: false };
    }

    const items = this.buildPrepaidItems(lease, periods);
    if (postpaid) items.push(...postpaid.items);
    const status =
      postpaid && !postpaid.complete ? BillStatus.PENDING : BillStatus.UNPAID;
    const bill = await this.persistBill({
      leaseId: lease.id,
      billingDate: billingDay,
      status,
      items,
      manager,
    });
    return { bill, created: true };
  }

  /**
   * 幂等检查：同租约同出账日已有未作废且含非押金条目的账单则视为已生成。
   * 押金账单可能与首期账单同日出账，不能视为已生成；已作废账单允许重新生成。
   */
  private async findExistingBillForDate(
    leaseId: string,
    billingDate: Date,
    manager: EntityManager,
  ): Promise<Bill | undefined> {
    const existingBills = await this.bills(manager).find({
      where: {
        leaseId,
        billingDate,
        status: Not(BillStatus.VOID),
      },
      relations: { items: true },
    });
    return existingBills.find((b) =>
      (b.items ?? []).some((item) => item.category !== BillCategory.DEPOSIT),
    );
  }

  /** 预付条目：当期房租与周期费用 */
  private buildPrepaidItems(
    lease: Lease,
    periods: ReturnType<BillingEngineService['calculateBillingPeriods']>,
  ): Array<Partial<BillItem>> {
    return [
      {
        category: BillCategory.RENT,
        name: '房租',
        amount: lease.rentAmount,
        periodStart: periods.prepaid.start,
        periodEnd: periods.prepaid.end,
      },
      ...(lease.fees ?? []).map((fee) => ({
        category:
          fee.type === FeeType.OTHER ? BillCategory.OTHER : BillCategory.FEE,
        name: fee.name,
        amount: fee.amount,
        periodStart: periods.prepaid.start,
        periodEnd: periods.prepaid.end,
      })),
    ];
  }

  /**
   * 后付条目：上期水电。读数齐全直接算金额；不齐时返回 0 元占位条目、
   * 调用方把整单置 PENDING 待抄表；读数倒退按 0 出账，待人工修正。
   */
  private async buildPostpaidItems(
    lease: Lease,
    periods: ReturnType<BillingEngineService['calculateBillingPeriods']>,
    manager: EntityManager,
  ): Promise<{ items: Array<Partial<BillItem>>; complete: boolean }> {
    const waterItem: Partial<BillItem> = {
      category: BillCategory.UTILITY,
      name: UTILITY_ITEM_NAMES.WATER,
      amount: 0,
      periodStart: periods.postpaid.start,
      periodEnd: periods.postpaid.end,
    };
    const powerItem: Partial<BillItem> = {
      category: BillCategory.UTILITY,
      name: UTILITY_ITEM_NAMES.POWER,
      amount: 0,
      periodStart: periods.postpaid.start,
      periodEnd: periods.postpaid.end,
    };
    const readings = await this.findUtilityReadingsForPeriod(
      lease.roomId,
      periods.postpaid.start,
      periods.postpaid.end,
      manager,
    );
    if (!hasCompleteUtilityReadings(readings)) {
      return { items: [waterItem, powerItem], complete: false };
    }
    try {
      const { waterAmount, powerAmount } = calculateUtilityLineAmounts({
        previousWater: readings.previousWater!.value,
        currentWater: readings.currentWater!.value,
        waterUnitPrice: lease.waterUnitPrice,
        previousPower: readings.previousPower!.value,
        currentPower: readings.currentPower!.value,
        powerUnitPrice: lease.powerUnitPrice,
      });
      waterItem.amount = waterAmount;
      powerItem.amount = powerAmount;
    } catch {
      // 读数倒退：水电按 0 出账，待人工修正
    }
    return { items: [waterItem, powerItem], complete: true };
  }

  /** 账单与条目落库，回写总额与状态（无应收金额的账单直接结清）并发布出账事件 */
  private async persistBill(input: {
    leaseId: string;
    billingDate: Date;
    status: BillStatus;
    items: Array<Partial<BillItem>>;
    manager: EntityManager;
  }): Promise<Bill> {
    const { leaseId, billingDate, status, items, manager } = input;
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        leaseId,
        billingDate,
        dueDate: billingDate,
        status,
      }),
    );
    const savedItems = await this.billItems(manager).save(
      items.map((item) =>
        this.billItems(manager).create({ ...item, billId: bill.id }),
      ),
    );
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: bill.id,
        payload: { billId: bill.id, leaseId },
      },
      manager,
    );
    return { ...bill, items: savedItems };
  }

  /** 为租约生成账单，返回本次新生成的账单列表 */
  async generateLeaseBills(
    lease: Lease,
    options?: {
      today?: Date;
      onlyCurrentPeriod?: boolean;
      skipIncompleteBills?: boolean;
    },
    manager?: EntityManager,
  ): Promise<Bill[]> {
    // 生效租约（ACTIVE + EXPIRED 占用中）出账；DRAFT/TERMINATED/RENEWED 不出账
    if (
      lease.status === LeaseStatus.DRAFT ||
      lease.status === LeaseStatus.TERMINATED ||
      lease.status === LeaseStatus.RENEWED
    )
      return [];
    const today = options?.today ?? new Date();
    const billingDates = this.getBillingDatesThrough(lease, today);
    const datesToGenerate =
      options?.onlyCurrentPeriod && billingDates.length > 0
        ? [billingDates[billingDates.length - 1]]
        : billingDates;

    const generated: Bill[] = [];
    for (const billingDate of datesToGenerate) {
      const { bill, created } = await this.createBillForBillingDate(
        lease,
        billingDate,
        manager,
        options?.skipIncompleteBills,
      );
      if (bill && created) generated.push(bill);
    }
    return generated;
  }

  /** 生成账单入口：指定租约或全部生效（ACTIVE + EXPIRED）租约 */
  async generateBills(options?: {
    leaseId?: string;
    today?: Date;
  }): Promise<{ leaseCount: number; billIds: string[] }> {
    if (!options?.leaseId) {
      return this.generateCurrentBills(options?.today);
    }
    const lease = await this.leaseQueries.findById(options.leaseId, {
      fees: true,
    });
    if (!lease) throw new NotFoundException('租约不存在');
    const bills = await this.generateLeaseBills(lease, {
      today: options.today,
    });
    return { leaseCount: 1, billIds: bills.map((bill) => bill.id) };
  }

  /** 为所有生效（ACTIVE + EXPIRED 占用中）租约生成当期账单 */
  async generateCurrentBills(
    today: Date = new Date(),
  ): Promise<{ leaseCount: number; billIds: string[] }> {
    const leases = await this.leaseQueries.findActive({ fees: true });
    const billIds: string[] = [];
    for (const lease of leases) {
      const bills = await this.generateLeaseBills(lease, { today });
      billIds.push(...bills.map((bill) => bill.id));
    }
    return { leaseCount: leases.length, billIds };
  }

  /** 创建押金账单（DEPOSIT 条目）与押金记录，供 leases 模块调用 */
  async createDepositBill(
    lease: Lease,
    type: DepositType,
    amount: number,
    manager?: EntityManager,
  ): Promise<Deposit | null> {
    if (amount <= 0) return null;
    // 无外部事务时自包事务：押金账单 + 押金记录 + Outbox 事件同事务提交
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.createDepositBill(lease, type, amount, transaction),
      );
    }
    const periodStart = startOfUtcDay(lease.startDate).toDate();
    const periodEnd = startOfUtcDay(lease.endDate).toDate();
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        leaseId: lease.id,
        billingDate: periodStart,
        dueDate: periodStart,
        status: BillStatus.UNPAID,
        source: BillSource.DEPOSIT,
        totalAmount: amount,
        paidAmount: 0,
      }),
    );
    await this.billItems(manager).save(
      this.billItems(manager).create({
        billId: bill.id,
        category: BillCategory.DEPOSIT,
        name: type === DepositType.ROOM ? '房间押金' : '钥匙押金',
        amount,
        periodStart,
        periodEnd,
      }),
    );
    await this.outbox.record(
      {
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: bill.id,
        payload: { billId: bill.id, leaseId: lease.id },
      },
      manager,
    );
    return this.depositService.create(
      {
        leaseId: lease.id,
        billId: bill.id,
        type,
        amount,
      },
      manager,
    );
  }

  /** 写入租约的初始水电读数（readingDate 为起租日 UTC 零点）；未提供的读数跳过 */
  async saveInitialReadings(
    lease: Lease,
    waterValue?: number,
    powerValue?: number,
    manager?: EntityManager,
  ): Promise<void> {
    const readings = this.meterReadings(manager);
    const readingDate = startOfUtcDay(lease.startDate).toDate();
    const base = {
      leaseId: lease.id,
      readingDate,
    };
    if (waterValue !== undefined) {
      const meter = await this.metersService.findOrCreateRoomMeter(
        lease.roomId,
        MeterType.WATER,
        manager,
      );
      await readings.save(
        readings.create({ ...base, meterId: meter.id, value: waterValue }),
      );
    }
    if (powerValue !== undefined) {
      const meter = await this.metersService.findOrCreateRoomMeter(
        lease.roomId,
        MeterType.POWER,
        manager,
      );
      await readings.save(
        readings.create({ ...base, meterId: meter.id, value: powerValue }),
      );
    }
  }

  /** 统计某租约的抄表读数条数 */
  async countLeaseReadings(
    leaseId: string,
    manager?: EntityManager,
  ): Promise<number> {
    return this.meterReadings(manager).count({ where: { leaseId } });
  }

  /** 同表计同日期已存在读数则更新，否则创建 */
  /** 委托共享 upsert（同表同日更新而非重复插入，日历日键匹配不受时区影响） */
  private upsertMeterReading(
    data: {
      meterId: string;
      leaseId: string;
      readingDate: Date;
      value: number;
    },
    manager?: EntityManager,
  ) {
    return upsertMeterReading(this.meterReadings(manager), data);
  }

  /** 为账单录入水电读数：计算水电金额、PENDING→UNPAID、upsert 抄表读数 */
  async applyUtilityReadingToBill(
    billId: string,
    readings: UtilityReadingInput,
    manager?: EntityManager,
  ): Promise<Bill> {
    // 无外部事务时自包事务：条目金额 + 状态 + 读数 + 总额回写多表写同事务提交
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.applyUtilityReadingToBill(billId, readings, transaction),
      );
    }
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { items: true, lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    const { waterItem, powerItem } = this.findUtilityItemsOrThrow(
      bill,
      '账单缺少水电项目',
    );

    const { waterAmount, powerAmount } = calculateUtilityLineAmounts({
      ...readings,
      waterUnitPrice: bill.lease.waterUnitPrice,
      powerUnitPrice: bill.lease.powerUnitPrice,
    });

    await this.billItems(manager).update(waterItem.id, {
      amount: waterAmount,
    });
    await this.billItems(manager).update(powerItem.id, {
      amount: powerAmount,
    });
    await this.bills(manager).update(bill.id, { status: BillStatus.UNPAID });

    await this.savePeriodReadings(
      bill.leaseId,
      bill.lease.roomId,
      waterItem,
      powerItem,
      readings,
      manager,
    );

    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return this.bills(manager).findOne({
      where: { id: bill.id },
      relations: { items: true },
    }) as Promise<Bill>;
  }

  /** 查找账单的水/电条目（按类别 + 标准名称），任一缺失即抛出指定错误 */
  private findUtilityItemsOrThrow(
    bill: Bill,
    errorMessage: string,
  ): { waterItem: BillItem; powerItem: BillItem } {
    const waterItem = bill.items.find(
      (item) =>
        item.category === BillCategory.UTILITY &&
        item.name === UTILITY_ITEM_NAMES.WATER,
    );
    const powerItem = bill.items.find(
      (item) =>
        item.category === BillCategory.UTILITY &&
        item.name === UTILITY_ITEM_NAMES.POWER,
    );
    if (!waterItem || !powerItem) throw new BadRequestException(errorMessage);
    return { waterItem, powerItem };
  }

  /** 把周期起止的水电读数回写为表计读数（水/电各起止两条，upsert 同日去重） */
  private async savePeriodReadings(
    leaseId: string,
    roomId: string,
    waterItem: BillItem,
    powerItem: BillItem,
    readings: UtilityReadingInput,
    manager?: EntityManager,
  ): Promise<void> {
    const waterMeter = await this.metersService.findOrCreateRoomMeter(
      roomId,
      MeterType.WATER,
      manager,
    );
    const powerMeter = await this.metersService.findOrCreateRoomMeter(
      roomId,
      MeterType.POWER,
      manager,
    );
    const entries: Array<[meterId: string, readingDate: Date, value: number]> =
      [
        [waterMeter.id, waterItem.periodStart, readings.previousWater],
        [waterMeter.id, waterItem.periodEnd, readings.currentWater],
        [powerMeter.id, powerItem.periodStart, readings.previousPower],
        [powerMeter.id, powerItem.periodEnd, readings.currentPower],
      ];
    for (const [meterId, readingDate, value] of entries) {
      await this.upsertMeterReading(
        { leaseId, meterId, readingDate, value },
        manager,
      );
    }
  }

  /** 按已有抄表读数重算账单水电条目；读数不足或倒退时保持原状 */
  async retryBillBilling(
    billId: string,
    manager?: EntityManager,
  ): Promise<Bill> {
    // 无外部事务时自包事务：条目金额 + 状态 + 总额回写多表写同事务提交
    if (!manager) {
      return this.dataSource.transaction((transaction) =>
        this.retryBillBilling(billId, transaction),
      );
    }
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { items: true, lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    const { waterItem, powerItem } = this.findUtilityItemsOrThrow(
      bill,
      '仅包含水电项目的账单需要重新出账',
    );

    const readings = await this.findUtilityReadingsForPeriod(
      bill.lease.roomId,
      waterItem.periodStart,
      waterItem.periodEnd,
      manager,
    );
    if (!hasCompleteUtilityReadings(readings)) return bill;

    let amounts: { waterAmount: number; powerAmount: number };
    try {
      amounts = calculateUtilityLineAmounts({
        previousWater: readings.previousWater!.value,
        currentWater: readings.currentWater!.value,
        waterUnitPrice: bill.lease.waterUnitPrice,
        previousPower: readings.previousPower!.value,
        currentPower: readings.currentPower!.value,
        powerUnitPrice: bill.lease.powerUnitPrice,
      });
    } catch {
      return bill;
    }

    await this.billItems(manager).update(waterItem.id, {
      amount: amounts.waterAmount,
    });
    await this.billItems(manager).update(powerItem.id, {
      amount: amounts.powerAmount,
    });
    await this.bills(manager).update(bill.id, { status: BillStatus.UNPAID });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return this.bills(manager).findOne({
      where: { id: bill.id },
      relations: { items: true },
    }) as Promise<Bill>;
  }
}
