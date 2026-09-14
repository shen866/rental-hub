import { businessDateStart } from '../../../common/utils/date.util';
import { BillRefund } from '../entities/bill-refund.entity';
import {
  runBillingTarget,
  pendingBillingAttempts,
} from '../../../common/utils/billing-attempt';
import {
  periodicRentAmount,
  rentMonthStart,
  rentalMonthIndex,
} from '../utils/rent-calculator';
import { billingValue, utilityAmount } from '../utils/meter-usage';
import { saveMeterReading } from '../utils/save-meter-reading';
import { findUtilityItems } from '../utils/utility-items';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  DataSource,
  EntityManager,
  In,
  Not,
  MoreThan,
  LessThanOrEqual,
} from 'typeorm';
import { MetersService } from '../../apartments';
import { Deposit, DepositType } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases';
import { FeeType } from '../../leases/entities/lease-fee.entity';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { lockBillMeters } from '../utils/lock-meter-bills';
import { recordBillAudit, billSnapshot } from '../utils/bill-audit';
import {
  AmountConfirmation,
  BillCategory,
  BillItem,
} from '../entities/bill-item.entity';
import { MeterReading, MeterType } from '../entities/meter-reading.entity';
import {
  ApplyUtilityReadingsBatchDto,
  UtilityReadingBatchItemResultDto,
} from '../dto/utility-reading-batch.dto';
import { PaymentsService } from './payments.service';
import { startOfDay } from '../../../common/utils/date.util';
import {
  hasCompleteUtilityReadings,
  findReadingAtOrBefore,
  type UtilityReadings,
} from '../../../common/utils/meter-readings';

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
  return {
    waterAmount: utilityAmount(
      input.previousWater,
      input.currentWater,
      input.waterUnitPrice,
    ),
    powerAmount: utilityAmount(
      input.previousPower,
      input.currentPower,
      input.powerUnitPrice,
    ),
  };
};

/**
 * 单个表计的用量金额：起止读数缺一或为同一条时不可算，返回 null 由调用方保持原金额待补抄；
 * 读数倒退仍抛 400，由调用方按「保持原状」处理。
 */
function lineUtilityAmount(
  previous: MeterReading | null,
  current: MeterReading | null,
  unitPrice: number,
): number | null {
  if (!previous || !current || previous.id === current.id) return null;
  return utilityAmount(
    billingValue(previous),
    billingValue(current),
    unitPrice,
  );
}

type BillingPeriods = ReturnType<
  BillingEngineService['calculateBillingPeriods']
>;

/** 预付条目：当期房租 + 租约周期费用（OTHER 类型归入其他类目） */
function buildPrepaidItems(
  lease: Lease,
  periods: BillingPeriods,
): Array<Partial<BillItem>> {
  return [
    {
      category: BillCategory.RENT,
      name: '房租',
      amount: periodicRentAmount(lease.rentAmount),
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

/** 账期计算与账单生成引擎（供 leases 模块复用，多表写操作可传外部事务） */
@Injectable()
export class BillingEngineService {
  private readonly logger = new Logger(BillingEngineService.name);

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

  /**
   * 计算某出账日的预付周期（当期租金/费用）与后付周期（上期水电）。
   * 仅固定期限租约把预付周期钳到结束日；EXPIRED 占用中与自动续租的不定期租约
   * 账期按正常周期延续（占用费），不钳结束日。
   */
  calculateBillingPeriods(lease: Lease, billingDate: Date) {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const billingDay = startOfDay(billingDate);
    const leaseEnd = lease.endDate ? startOfDay(lease.endDate) : null;
    const leaseStart = startOfDay(lease.startDate);
    const monthIndex = rentalMonthIndex(lease.startDate, billingDate);
    const prepaidEnd = rentMonthStart(
      lease.startDate,
      monthIndex + months,
    ).subtract(1, 'day');
    const postpaidStart = rentMonthStart(
      lease.startDate,
      Math.max(0, monthIndex - months),
    );
    // 无固定结束日 / 到期未退仍占用：账期不收窄，按完整周期出账
    const prepaidEndClamped =
      lease.status !== LeaseStatus.EXPIRED &&
      leaseEnd !== null &&
      prepaidEnd.isAfter(leaseEnd, 'day')
        ? leaseEnd
        : prepaidEnd;

    return {
      prepaid: {
        start: billingDay.toDate(),
        end: prepaidEndClamped.toDate(),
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

  /**
   * 租约开始日至出账上界之间的全部出账日。
   * 上界取「结束日 / 今天」中较早者；EXPIRED 占用中与自动续租的不定期租约
   * 无结束日可钳，一律出账到今天为止（持续占用则持续出账）。
   */
  getBillingDatesThrough(
    lease: Lease,
    today: Date = businessDateStart(),
  ): Date[] {
    if (
      lease.importHandover &&
      lease.importHandover.managementStatus !== 'MANAGED'
    )
      return [];
    const months = CYCLE_MONTHS[lease.rentCycle];
    const leaseEnd = lease.endDate ? startOfDay(lease.endDate) : null;
    const end =
      lease.status === LeaseStatus.EXPIRED ||
      leaseEnd === null ||
      startOfDay(today).isBefore(leaseEnd, 'day')
        ? startOfDay(today)
        : leaseEnd;
    const dates: Date[] = [];
    let index = 0;
    let cursor = rentMonthStart(lease.startDate, index);
    while (cursor.isBefore(end, 'day') || cursor.isSame(end, 'day')) {
      if (
        !lease.importHandover?.rentFrom ||
        !cursor.isBefore(startOfDay(lease.importHandover.rentFrom), 'day')
      )
        dates.push(cursor.toDate());
      index += months;
      cursor = rentMonthStart(lease.startDate, index);
    }
    return dates;
  }

  /** 下次出账日：第一个 ≥ today 的出账日（无则 null），供抄表预告复用 */
  getNextBillingDate(
    lease: Lease,
    today: Date = businessDateStart(),
  ): Date | null {
    // 推算上界前移一个付款周期，保证序列中必含下一个 ≥ today 的出账日
    const months = CYCLE_MONTHS[lease.rentCycle];
    const horizon = startOfDay(today).add(months, 'month').toDate();
    const dates = this.getBillingDatesThrough(lease, horizon);
    const next = dates.find(
      (date) => !startOfDay(date).isBefore(startOfDay(today), 'day'),
    );
    return next ?? null;
  }

  /** 指定出账日的后付周期水电读数是否齐全（齐全则出账当天可直接 UNPAID）；首期无后付周期视为齐全 */
  async hasCompleteReadingsForBillingDate(
    lease: Lease,
    billingDate: Date,
  ): Promise<boolean> {
    if (startOfDay(billingDate).isSame(startOfDay(lease.startDate), 'day'))
      return true;
    const periods = this.calculateBillingPeriods(lease, billingDate);
    return this.hasCompleteReadings(lease.roomId, periods);
  }

  /** 后付周期起止的水电读数是否齐全 */
  private async hasCompleteReadings(
    roomId: string,
    periods: BillingPeriods,
    manager?: EntityManager,
  ): Promise<boolean> {
    const readings = await this.findUtilityReadingsForPeriod(
      roomId,
      periods.postpaid.start,
      periods.postpaid.end,
      manager,
    );
    return hasCompleteUtilityReadings(readings);
  }

  /** 查询后付周期起止的水电读数（按房间解析分表，向后对齐取读数） */
  private async findUtilityReadingsForPeriod(
    roomId: string,
    periodStart: Date,
    periodEnd: Date,
    manager?: EntityManager,
  ): Promise<UtilityReadings> {
    const result: UtilityReadings = {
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
      result.previousWater = await findReadingAtOrBefore(
        this.meterReadings(manager),
        waterMeter.id,
        periodStart,
      );
      result.currentWater = await findReadingAtOrBefore(
        this.meterReadings(manager),
        waterMeter.id,
        periodEnd,
      );
    }
    if (powerMeter) {
      result.previousPower = await findReadingAtOrBefore(
        this.meterReadings(manager),
        powerMeter.id,
        periodStart,
      );
      result.currentPower = await findReadingAtOrBefore(
        this.meterReadings(manager),
        powerMeter.id,
        periodEnd,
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
    const currentLease = await manager.getRepository(Lease).findOne({
      where: { id: lease.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !currentLease ||
      [LeaseStatus.TERMINATED, LeaseStatus.RENEWED, LeaseStatus.DRAFT].includes(
        currentLease.status,
      )
    ) {
      return { bill: null, created: false };
    }
    if (
      currentLease.importHandover &&
      (currentLease.importHandover.managementStatus !== 'MANAGED' ||
        !currentLease.importHandover.rentFrom ||
        startOfDay(billingDate).isBefore(
          startOfDay(currentLease.importHandover.rentFrom),
          'day',
        ))
    )
      return { bill: null, created: false };
    // currentLease 未加载 fees 关系，展开会覆盖入参已加载的费用，显式保留
    lease = { ...lease, ...currentLease, fees: lease.fees };
    const billingDay = startOfDay(billingDate).toDate();
    const existing = await this.findExistingPeriodicBill(
      lease.id,
      billingDay,
      manager,
    );
    if (existing) return { bill: existing, created: false };

    const periods = this.calculateBillingPeriods(lease, billingDate);
    const hasPostpaid =
      !lease.importHandover &&
      !startOfDay(billingDate).isSame(startOfDay(lease.startDate), 'day');
    // 非首期且要求跳过读数不足账期时，提前检查读数覆盖
    if (
      skipIfIncomplete &&
      hasPostpaid &&
      !(await this.hasCompleteReadings(lease.roomId, periods, manager))
    ) {
      return { bill: null, created: false };
    }

    const { items, status } = await this.computeBillItems(
      lease,
      periods,
      hasPostpaid,
      manager,
    );
    const bill = await this.persistBill(
      lease,
      billingDay,
      items,
      status,
      manager,
    );
    return { bill, created: true };
  }

  /** 幂等检查：同租约同出账日已有未作废且含非押金条目的周期账单则视为已生成 */
  private async findExistingPeriodicBill(
    leaseId: string,
    billingDay: Date,
    manager: EntityManager,
  ): Promise<Bill | null> {
    // 押金账单可能与首期账单同日出账，不能视为已生成；已作废账单允许重新生成
    const existingBills = await this.bills(manager).find({
      where: {
        leaseId,
        billingDate: billingDay,
        source: BillSource.PERIODIC,
        status: Not(BillStatus.VOID),
      },
      relations: { items: true },
    });
    return (
      existingBills.find((b) =>
        (b.items ?? []).some(
          (item) =>
            item.category === BillCategory.RENT ||
            item.category === BillCategory.FEE,
        ),
      ) ?? null
    );
  }

  /** 组装账单条目（预付租金/费用 + 后付水电）并定出初始状态 */
  private async computeBillItems(
    lease: Lease,
    periods: BillingPeriods,
    hasPostpaid: boolean,
    manager: EntityManager,
  ): Promise<{ items: Array<Partial<BillItem>>; status: BillStatus }> {
    const items = buildPrepaidItems(lease, periods);
    if (!hasPostpaid) return { items, status: BillStatus.UNPAID };
    const utility = await this.resolveUtilityItems(lease, periods, manager);
    items.push(...utility.items);
    return { items, status: utility.status };
  }

  /** 上期水电条目：读数齐全直接算金额；不足置 PENDING 待抄表；倒退按 0 出账待人工修正 */
  private async resolveUtilityItems(
    lease: Lease,
    periods: BillingPeriods,
    manager: EntityManager,
  ): Promise<{ items: Array<Partial<BillItem>>; status: BillStatus }> {
    const waterItem: Partial<BillItem> = {
      category: BillCategory.UTILITY,
      name: '水费',
      amount: 0,
      periodStart: periods.postpaid.start,
      periodEnd: periods.postpaid.end,
    };
    const powerItem: Partial<BillItem> = {
      category: BillCategory.UTILITY,
      name: '电费',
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
    const water = resolveUtilityAmount(
      readings.previousWater,
      readings.currentWater,
      lease.waterUnitPrice,
    );
    const power = resolveUtilityAmount(
      readings.previousPower,
      readings.currentPower,
      lease.powerUnitPrice,
    );
    Object.assign(waterItem, water);
    Object.assign(powerItem, power);
    const status = [water, power].some(
      (item) => item.confirmation !== AmountConfirmation.CONFIRMED,
    )
      ? BillStatus.PENDING
      : BillStatus.UNPAID;
    return { items: [waterItem, powerItem], status };
  }

  /** 落库账单与条目、回写总额状态，并发出 BillGenerated 领域事件 */
  private async persistBill(
    lease: Lease,
    billingDay: Date,
    items: Array<Partial<BillItem>>,
    status: BillStatus,
    manager: EntityManager,
  ): Promise<Bill> {
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        leaseId: lease.id,
        billingDate: billingDay,
        dueDate: billingDay,
        status,
      }),
    );
    const savedItems = await this.billItems(manager).save(
      items.map((item) =>
        this.billItems(manager).create({ ...item, billId: bill.id }),
      ),
    );
    // 回写总额与状态（无应收金额的账单直接结清）
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    await this.outbox.record(
      {
        eventType: DomainEventType.BillGenerated,
        aggregateType: AggregateType.Bill,
        aggregateId: bill.id,
        payload: { billId: bill.id, leaseId: lease.id },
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
    const today = options?.today ?? businessDateStart();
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
    if (lease.importHandover)
      generated.push(
        ...(await this.generateImportedUtilities(lease.id, today, manager)),
      );
    return generated;
  }

  /** 导入租约水电独立接管：从已结算终值接续，缺少起算点不补零、不影响收租。 */
  private async generateImportedUtilities(
    leaseId: string,
    today: Date,
    manager?: EntityManager,
  ): Promise<Bill[]> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.generateImportedUtilities(leaseId, today, transaction),
      );
    const lease = await manager
      .getRepository(Lease)
      .findOne({ where: { id: leaseId }, lock: { mode: 'pessimistic_write' } });
    if (
      !lease?.importHandover ||
      lease.importHandover.managementStatus !== 'MANAGED' ||
      ![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED].includes(lease.status) ||
      startOfDay(today).isBefore(
        startOfDay(lease.importHandover.takeoverDate),
        'day',
      )
    )
      return [];
    const result: Bill[] = [];
    for (const [name, baselineId, price] of [
      [
        '水费',
        lease.importHandover.waterBillingMode === 'METERED'
          ? lease.importHandover.waterReadingId
          : null,
        lease.waterUnitPrice,
      ],
      [
        '电费',
        lease.importHandover.powerBillingMode === 'METERED'
          ? lease.importHandover.powerReadingId
          : null,
        lease.powerUnitPrice,
      ],
    ] as const) {
      if (!baselineId) continue;
      const baseline = await this.meterReadings(manager).findOneByOrFail({
        id: baselineId,
      });
      const billed = await this.billItems(manager).findOne({
        where: {
          name,
          category: BillCategory.UTILITY,
          periodEnd: MoreThan(baseline.readingDate),
          bill: { leaseId, status: Not(BillStatus.VOID) },
        },
        order: { periodEnd: 'DESC' },
      });
      const previous = billed
        ? await this.meterReadings(manager).findOneBy({
            meterId: baseline.meterId,
            readingDate: billed.periodEnd,
          })
        : baseline;
      if (!previous)
        throw new BadRequestException('已出账用量缺少对应读数，请核对后再出账');
      const current = await this.meterReadings(manager).findOne({
        where: {
          meterId: baseline.meterId,
          readingDate: LessThanOrEqual(startOfDay(today).toDate()),
        },
        order: { readingDate: 'DESC' },
      });
      if (
        !current ||
        !startOfDay(current.readingDate).isAfter(
          startOfDay(previous.readingDate),
          'day',
        )
      )
        continue;
      const amount = utilityAmount(
        billingValue(previous),
        billingValue(current),
        price,
      );
      result.push(
        await this.persistBill(
          lease,
          startOfDay(today).toDate(),
          [
            {
              name,
              category: BillCategory.UTILITY,
              amount,
              periodStart: previous.readingDate,
              periodEnd: current.readingDate,
            },
          ],
          BillStatus.UNPAID,
          manager,
        ),
      );
    }
    return result;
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
    today: Date = businessDateStart(),
  ): Promise<{ leaseCount: number; billIds: string[] }> {
    const leases = await this.leaseQueries.findActive({ fees: true });
    const billIds: string[] = [];
    for (const lease of leases) {
      const bills = await runBillingTarget(
        this.dataSource,
        'RECEIVABLE',
        lease.id,
        today,
        () => this.generateLeaseBills(lease, { today }),
      );
      billIds.push(...bills.map((bill) => bill.id));
    }
    return { leaseCount: leases.length, billIds };
  }

  failures() {
    return pendingBillingAttempts(this.dataSource, 'RECEIVABLE');
  }

  /** 重试指定失败目标，成功后清除该目标已覆盖日期内的告警。 */
  async retryFailure(id: string) {
    const failure = (await this.failures()).find((item) => item.id === id);
    if (!failure) throw new NotFoundException('待处理失败记录不存在');
    return runBillingTarget(
      this.dataSource,
      'RECEIVABLE',
      failure.targetId,
      new Date(),
      async () => {
        const result = await this.generateBills({ leaseId: failure.targetId });
        return result.billIds.map((billId) => ({ id: billId }));
      },
    );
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
    const periodStart = startOfDay(lease.startDate).toDate();
    // 押金账期：固定期限取整个租期，不定期租约（无结束日）取起租日当天
    const periodEnd = lease.endDate
      ? startOfDay(lease.endDate).toDate()
      : periodStart;
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        leaseId: lease.id,
        billingDate: periodStart,
        dueDate: periodStart,
        status: BillStatus.UNPAID,
        source: BillSource.DEPOSIT,
        totalAmount: amount,
        confirmedAmount: amount,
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
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.saveInitialReadings(lease, waterValue, powerValue, transaction),
      );
    const readingDate = startOfDay(lease.startDate).toDate();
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
      await saveMeterReading(manager, {
        ...base,
        meterId: meter.id,
        value: waterValue,
      });
    }
    if (powerValue !== undefined) {
      const meter = await this.metersService.findOrCreateRoomMeter(
        lease.roomId,
        MeterType.POWER,
        manager,
      );
      await saveMeterReading(manager, {
        ...base,
        meterId: meter.id,
        value: powerValue,
      });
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
  private async upsertMeterReading(
    data: {
      meterId: string;
      leaseId: string;
      readingDate: Date;
      value: number;
    },
    manager?: EntityManager,
  ) {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        saveMeterReading(transaction, data),
      );
    return saveMeterReading(manager, data);
  }

  /** 为账单录入水电读数：计算水电金额、PENDING→UNPAID、upsert 抄表读数 */
  async applyUtilityReadingToBill(
    billId: string,
    readings: UtilityReadingInput,
    manager?: EntityManager,
  ): Promise<Bill> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.applyUtilityReadingToBill(billId, readings, transaction),
      );
    await lockBillMeters(manager, billId);
    await this.bills(manager).findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { items: true, lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (
      [BillStatus.VOID, BillStatus.WRITTEN_OFF, BillStatus.UNVERIFIED].includes(
        bill.status,
      )
    )
      throw new BadRequestException('该账单状态不允许补录或重算');
    if (bill.source === BillSource.HISTORY || bill.lease.importHandover)
      return bill;
    if ((bill.paidAmount ?? 0) !== 0 && bill.status !== BillStatus.PENDING)
      throw new BadRequestException(
        '已收款账单请通过读数更正或账单调整操作并填写原因',
      );
    const { waterItem, powerItem } = findUtilityItems(bill.items);
    if (!waterItem || !powerItem)
      throw new BadRequestException('账单缺少水电项目');

    const readingBase = {
      leaseId: bill.leaseId,
    };
    const waterMeter = await this.metersService.findOrCreateRoomMeter(
      bill.lease.roomId,
      MeterType.WATER,
      manager,
    );
    const powerMeter = await this.metersService.findOrCreateRoomMeter(
      bill.lease.roomId,
      MeterType.POWER,
      manager,
    );
    const previousWater = await this.upsertMeterReading(
      {
        ...readingBase,
        meterId: waterMeter.id,
        readingDate: waterItem.periodStart,
        value: readings.previousWater,
      },
      manager,
    );
    const currentWater = await this.upsertMeterReading(
      {
        ...readingBase,
        meterId: waterMeter.id,
        readingDate: waterItem.periodEnd,
        value: readings.currentWater,
      },
      manager,
    );
    const previousPower = await this.upsertMeterReading(
      {
        ...readingBase,
        meterId: powerMeter.id,
        readingDate: powerItem.periodStart,
        value: readings.previousPower,
      },
      manager,
    );
    const currentPower = await this.upsertMeterReading(
      {
        ...readingBase,
        meterId: powerMeter.id,
        readingDate: powerItem.periodEnd,
        value: readings.currentPower,
      },
      manager,
    );

    const { waterAmount, powerAmount } = calculateUtilityLineAmounts({
      previousWater: billingValue(previousWater),
      currentWater: billingValue(currentWater),
      previousPower: billingValue(previousPower),
      currentPower: billingValue(currentPower),
      waterUnitPrice: bill.lease.waterUnitPrice,
      powerUnitPrice: bill.lease.powerUnitPrice,
    });
    await this.billItems(manager).update(waterItem.id, {
      amount: waterAmount,
      confirmation: AmountConfirmation.CONFIRMED,
      confirmationReason: null,
    });
    await this.billItems(manager).update(powerItem.id, {
      amount: powerAmount,
      confirmation: AmountConfirmation.CONFIRMED,
      confirmationReason: null,
    });
    await this.bills(manager).update(bill.id, { status: BillStatus.UNPAID });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return this.bills(manager).findOne({
      where: { id: bill.id },
      relations: { items: true },
    }) as Promise<Bill>;
  }

  /**
   * 批量补录水电读数：逐账单独立事务（复用 applyUtilityReadingToBill），
   * 单期校验失败只标记该条，不影响其他期次。
   */
  async applyUtilityReadingsBatch(
    input: ApplyUtilityReadingsBatchDto,
  ): Promise<UtilityReadingBatchItemResultDto[]> {
    const results: UtilityReadingBatchItemResultDto[] = [];
    for (const item of input.items) {
      const { billId, ...readings } = item;
      try {
        await this.applyUtilityReadingToBill(billId, readings);
        results.push({ billId, success: true });
      } catch (error) {
        if (!(
          error instanceof BadRequestException ||
          error instanceof NotFoundException
        ))
          throw error;
        results.push({ billId, success: false, error: error.message });
      }
    }
    return results;
  }

  /** 按已有抄表读数重算账单水电条目；读数不足或倒退时保持原状 */
  async retryBillBilling(
    billId: string,
    manager?: EntityManager,
    correction?: { reason: string; userId: string },
  ): Promise<Bill> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.retryBillBilling(billId, transaction, correction),
      );
    await lockBillMeters(manager, billId);
    await this.bills(manager).findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { items: true, lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (
      [BillStatus.VOID, BillStatus.WRITTEN_OFF, BillStatus.UNVERIFIED].includes(
        bill.status,
      )
    )
      throw new BadRequestException('该账单状态不允许补录或重算');
    if (bill.source === BillSource.HISTORY || bill.lease.importHandover)
      return bill;
    const { waterItem, powerItem } = findUtilityItems(bill.items);
    if (!waterItem && !powerItem) return bill;
    const period = waterItem ?? powerItem!;

    const readings = await this.findUtilityReadingsForPeriod(
      bill.lease.roomId,
      period.periodStart,
      period.periodEnd,
      manager,
    );
    const changes = [
      waterItem && {
        item: waterItem,
        value: resolveUtilityAmount(
          readings.previousWater,
          readings.currentWater,
          bill.lease.waterUnitPrice,
        ),
      },
      powerItem && {
        item: powerItem,
        value: resolveUtilityAmount(
          readings.previousPower,
          readings.currentPower,
          bill.lease.powerUnitPrice,
        ),
      },
    ].filter((change): change is NonNullable<typeof change> => !!change);
    const modifiesConfirmed = changes.some(
      ({ item, value }) =>
        item.confirmation !== AmountConfirmation.MISSING_READING &&
        item.confirmation !== AmountConfirmation.INVALID_READING &&
        (item.amount !== value.amount ||
          value.confirmation !== AmountConfirmation.CONFIRMED),
    );
    if ((bill.paidAmount ?? 0) !== 0 && modifiesConfirmed && !correction)
      throw new BadRequestException('已收款账单请通过读数更正操作并填写原因');
    for (const { item, value } of changes)
      await this.billItems(manager).update(item.id, value);
    await this.bills(manager).update(bill.id, {
      revision: (bill.revision ?? 0) + 1,
    });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    const updated = await this.bills(manager).findOne({
      where: { id: bill.id },
      relations: { items: true },
    });
    if (correction && modifiesConfirmed && updated) {
      const audit = await recordBillAudit(
        manager,
        bill,
        'READING_CORRECTION',
        correction.reason,
        correction.userId,
        billSnapshot(updated),
      );
      await manager
        .getRepository(BillRefund)
        .update({ billId: bill.id }, { auditId: audit.id });
    }
    return updated as Bill;
  }

  /**
   * 更正房间读数后重算该房间全部可重算账单的水电条目（周期账单 + 退租结算），
   * 返回水电金额实际发生变化的账单 id；读数不足或倒退的账单保持原状。
   * 已作废与已核销（终态）账单不回写，避免改动静默改写核销口径。
   */
  async recalculateRoomUtilityBills(
    roomId: string,
    manager?: EntityManager,
    correction?: { reason: string; userId: string },
  ): Promise<string[]> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.recalculateRoomUtilityBills(roomId, transaction, correction),
      );
    const candidates = await this.bills(manager).find({
      where: {
        status: Not(In([BillStatus.VOID, BillStatus.WRITTEN_OFF])),
        source: Not(BillSource.HISTORY),
        lease: { roomId },
      },
      relations: { items: true },
    });
    const recalculated: string[] = [];
    for (const candidate of candidates) {
      const before = utilityLineAmounts(candidate.items ?? []);
      if (!before) continue;
      const updated = await this.retryBillBilling(
        candidate.id,
        manager,
        correction,
      );
      const after = utilityLineAmounts(updated.items ?? []);
      if (after && !sameLineAmounts(before, after))
        recalculated.push(candidate.id);
    }
    return recalculated;
  }
}

/** 账单现有水电条目金额（两者皆缺时为 null） */
function utilityLineAmounts(
  items: BillItem[],
): { water: number; power: number } | null {
  const { waterItem, powerItem } = findUtilityItems(items);
  if (!waterItem && !powerItem) return null;
  return { water: waterItem?.amount ?? 0, power: powerItem?.amount ?? 0 };
}

const sameLineAmounts = (
  a: { water: number; power: number },
  b: { water: number; power: number },
): boolean => a.water === b.water && a.power === b.power;

/** 水电各自确认；异常用量不作为已确认零额收费。 */
function resolveUtilityAmount(
  previous: MeterReading | null,
  current: MeterReading | null,
  price: number,
) {
  try {
    const amount = lineUtilityAmount(previous, current, price);
    return amount === null
      ? {
          amount: 0,
          confirmation: AmountConfirmation.MISSING_READING,
          confirmationReason: '起止读数待补齐',
        }
      : {
          amount,
          confirmation: AmountConfirmation.CONFIRMED,
          confirmationReason: null,
        };
  } catch (error) {
    if (!(error instanceof BadRequestException)) throw error;
    return {
      amount: 0,
      confirmation: AmountConfirmation.INVALID_READING,
      confirmationReason: error.message,
    };
  }
}
