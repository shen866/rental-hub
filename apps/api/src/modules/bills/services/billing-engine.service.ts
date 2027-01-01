import {
  requireLockedLease,
  lockLeaseRow,
  leaseWithBillingTerms,
  firstBillingMonthIndex,
  LeaseBillingCursorService,
  LeaseQueryService,
  billingMonthsOn,
  nextLeaseBillingDate,
  pendingLeaseBillingDay,
  previousLeaseBillingDate,
  leaseRentOn,
  rentChangesForVersion,
  leaseFeesOn,
} from '../../leases';
import { ContractDepositBillsService } from './contract-deposit-bills.service';
import {
  CYCLE_MONTHS,
  Lease,
  LegacyLeaseStage,
  TRANSFER_OUT_STAGES,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { datedTermOn } from '../../../shared/dated-rates';
import {
  dateKeyOf,
  businessDateStart,
  startOfDay,
  monthOf,
  monthShift,
  monthKeyOf,
} from '../../../common/utils/date.util';
import { randomUUID } from 'node:crypto';
import { receivableCategoryLabels } from '../../../shared/opening-bill-categories';
import { assertBillAmountEditable } from '../utils/bill-amount-lock';
import { LeaseChargesService } from './lease-charges.service';
import { BillDifferencesService } from './bill-differences.service';
import {
  runBillingTarget,
  pendingBillingAttempts,
} from '../../../shared/billing-attempt';
import { paymentDateOf, rentMonthStart } from '../utils/rent-calculator';
import { utilityAmount } from '../utils/utility-amount';
import {
  billingValue,
  saveMeterReading,
  MetersService,
  findTenancyReadingAtMonth,
  type UtilityReadings,
} from '../../apartments';
import {
  createReceivable,
  issueStatementItem,
} from '../utils/create-receivable';
import { allocateBillRef } from '../utils/bill-ref';
import { roundMoney, subMoney } from '../../../common/utils/money.util';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Between, DataSource, EntityManager, In, Not } from 'typeorm';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import { DepositService } from '../../deposit-accounts';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { lockBillMeters } from '../utils/lock-meter-bills';
import {
  AmountConfirmation,
  BillCategory,
  ReceivableDraft,
  DEPOSIT_ITEM_NAMES,
  UTILITY_ITEM_NAMES,
} from '../entities/receivable.types';
import {
  MeterReading,
  MeterType,
} from '../../apartments/entities/meter-reading.entity';
import {
  ApplyUtilityReadingsBatchDto,
  UtilityReadingBatchItemResultDto,
} from '../dto/utility-reading-batch.dto';
import {
  UtilityReadingContextDto,
  UtilityReadingDto,
} from '../dto/utility-reading.dto';
import { PaymentsService } from './payments.service';
import type { RequiredReadingMonth } from '../utils/reading-task-status';

const DEFAULT_BILLING_LEAD_DAYS = 7;

/**
 * 单个表计的用量金额：起止任一月份读数缺失时不可算，返回 null 由调用方保持原金额待补抄；
 * 读数倒退仍抛 400，由调用方按「保持原状」处理。
 */
function lineUtilityAmount(
  previous: MeterReading | null,
  current: MeterReading | null,
  unitPrice: number,
): number | null {
  if (!previous || !current) return null;
  return utilityAmount(
    billingValue(previous),
    billingValue(current),
    unitPrice,
  );
}

type BillingPeriods = ReturnType<
  BillingEngineService['calculateBillingPeriods']
>;

/** 出账读数解析结果：读数 + 分表存在性（表计缺失的水电不属于按表计费口径） */
type BillingReadings = UtilityReadings;

/** 新约首期后付水电以原租约末期的真实读数作为上期。 */
function openingUsage(lease: Lease, billingDate: Date) {
  if (
    lease.renewedFromLeaseId &&
    lease.openingUsageFrom &&
    dateKeyOf(billingDate) === dateKeyOf(lease.startDate)
  )
    return { leaseId: lease.renewedFromLeaseId, from: lease.openingUsageFrom };
}

/** 预付条目：当期房租 + 所有按期附加费，统一归入 FEE 类目 */
function buildPrepaidItems(
  lease: Lease,
  periods: BillingPeriods,
): Array<Partial<ReceivableDraft>> {
  const cycleStart = startOfDay(periods.prepaid.start);
  const coveredStart = cycleStart.isBefore(lease.startDate, 'day')
    ? startOfDay(lease.startDate)
    : cycleStart;
  return [
    {
      category: BillCategory.RENT,
      name: '房租',
      amount: roundMoney(
        (leaseRentOn(lease, dateKeyOf(periods.prepaid.start)) *
          (startOfDay(periods.prepaid.end).diff(coveredStart, 'day') + 1)) /
          nextLeaseBillingDate(lease, periods.prepaid.start).diff(
            startOfDay(periods.prepaid.start),
            'day',
          ),
      ),
      periodStart: coveredStart.toDate(),
      periodEnd: periods.prepaid.end,
    },
    ...leaseFeesOn(
      lease.fees ?? [],
      rentChangesForVersion(lease),
      periods.prepaid.start,
    ).map((fee) => ({
      category: BillCategory.FEE,
      name: fee.name,
      amount: fee.amount,
      periodStart: coveredStart.toDate(),
      periodEnd: periods.prepaid.end,
    })),
  ];
}

/** 账期计算与账单生成引擎（供 leases 模块复用，多表写操作可传外部事务） */
@Injectable()
export class BillingEngineService {
  /** 签约预览与实际出账共用预付周期和尾期折算，押金另列。 */
  previewInitialRent(lease: Lease) {
    const periods = this.calculateBillingPeriods(lease, lease.startDate);
    const [rent] = buildPrepaidItems(lease, periods);
    return { rent: rent.amount!, periodEnd: dateKeyOf(periods.prepaid.end) };
  }
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly depositService: DepositService,
    private readonly billingCursor: LeaseBillingCursorService,
    private readonly metersService: MetersService,
    private readonly outbox: OutboxPublisher,
    private readonly differences: BillDifferencesService,
    private readonly leaseCharges: LeaseChargesService,
    private readonly contractDeposits: ContractDepositBillsService,
  ) {}

  /**
   * 计算某出账日的预付周期（当期租金/费用）与后付周期（上期水电）。
   * 仅固定期限租约把预付周期钳到结束日；EXPIRED 占用中与自动续租的不定期租约
   * 账期按正常周期延续（占用费），不钳结束日。
   */
  calculateBillingPeriods(lease: Lease, billingDate: Date) {
    const billingDay = startOfDay(billingDate);
    const leaseEnd = lease.endDate ? startOfDay(lease.endDate) : null;
    const leaseStart = startOfDay(lease.startDate);
    const prepaidEnd = nextLeaseBillingDate(lease, billingDate).subtract(
      1,
      'day',
    );
    const postpaidStart = previousLeaseBillingDate(lease, billingDate);
    // 无固定结束日 / 到期未退仍占用：账期不收窄，按完整周期出账
    const prepaidEndClamped =
      (lease.status !== LeaseStatus.EXPIRED || !!lease.terminatedAt) &&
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
        start:
          openingUsage(lease, billingDate)?.from ??
          (postpaidStart.isBefore(leaseStart, 'day')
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
    if (lease.managementHandoverId) return [];
    if (
      lease.importHandover &&
      lease.importHandover.managementStatus !== 'MANAGED'
    )
      return [];
    const leaseEnd = lease.endDate ? startOfDay(lease.endDate) : null;
    const end =
      (lease.status === LeaseStatus.EXPIRED && !lease.terminatedAt) ||
      leaseEnd === null ||
      startOfDay(today).isBefore(leaseEnd, 'day')
        ? startOfDay(today)
        : leaseEnd;
    const dates: Date[] = [];
    let cursor = startOfDay(this.firstBillingDate(lease));
    while (!cursor.isAfter(end, 'day')) {
      dates.push(cursor.toDate());
      cursor = nextLeaseBillingDate(lease, cursor.toDate());
    }
    return dates;
  }

  /**
   * 下一个待出账日：出账游标指向的日期（游标为空回落序列首日，与出账懒收养一致）。
   * 已出账的周期日游标已越过、不再返回；返回下一周期，供抄表任务的出账倒计时与逾期判断使用。
   */
  getPendingBillingDate(lease: Lease): Date {
    return pendingLeaseBillingDay(lease).toDate();
  }

  /**
   * 截至 horizon 的全部应抄月份：对每个有后付水电话的出账日取其「本期 + 上期」月份。
   * 首个出账日无后付水电（普通租约）时，初始读数即首个后付账单的上期；迁入租约首个
   * 出账日即有后付水电，初始读数为其上期（= 出账日往前一个账期）。同月只保留最早到期的一条。
   */
  getRequiredReadingMonths(
    lease: Lease,
    horizon?: Date,
  ): RequiredReadingMonth[] {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const first = startOfDay(this.firstBillingDate(lease));
    const firstHasPostpaid = !first.isSame(startOfDay(lease.startDate), 'day');
    const initialMonth = firstHasPostpaid
      ? monthShift(monthOf(first.toDate()), -months)
      : monthOf(first.toDate());
    const byMonth = new Map<string, RequiredReadingMonth>();
    byMonth.set(monthKeyOf(initialMonth), {
      month: initialMonth,
      billingDate: first.toDate(),
    });
    for (const date of this.getBillingDatesThrough(lease, horizon)) {
      // 首个出账日无后付水电，不产生读数需求
      if (startOfDay(date).isSame(startOfDay(lease.startDate), 'day')) continue;
      const current = monthOf(date);
      // 先上期后本期，同月以最早到期日为准（Map 已存在则不覆盖）
      for (const month of [
        monthOf(previousLeaseBillingDate(lease, date).toDate()),
        current,
      ]) {
        const key = monthKeyOf(month);
        if (!byMonth.has(key)) byMonth.set(key, { month, billingDate: date });
      }
    }
    return [...byMonth.values()].sort(
      (a, b) => a.month.getTime() - b.month.getTime(),
    );
  }

  /**
   * 逐周期生成独立账单，账单和游标同事务提交；待抄表水电不阻塞其他费用。
   * 日常每次最多补十二期，终止结算可完整推进到退租日。
   */
  async billUpTo(
    leaseId: string,
    options?: {
      horizon?: Date;
      manager?: EntityManager;
      forTermination?: boolean;
    },
  ): Promise<{ billIds: string[] }> {
    if (!options?.manager) {
      return this.dataSource.transaction((transaction) =>
        this.billUpTo(leaseId, { ...options, manager: transaction }),
      );
    }
    const manager = options.manager;
    const locked = await lockLeaseRow(manager, leaseId);
    if (!locked || !this.isBillable(locked)) return { billIds: [] };
    const lease = await leaseWithBillingTerms(manager, leaseId);
    if (!lease) return { billIds: [] };

    // 游标为空时按首个计费周期初始化。
    let cursor = startOfDay(this.getPendingBillingDate(lease));
    const leadDays =
      lease.legacyStage === LegacyLeaseStage.PENDING_PAYMENT ||
      options.forTermination
        ? 0
        : await this.billingLeadDays(manager);
    const horizon = startOfDay(options?.horizon ?? businessDateStart()).add(
      leadDays,
      'day',
    );
    const bound = startOfDay(this.billingBound(lease, horizon.toDate()));
    const rentFrom = lease.importHandover?.rentFrom
      ? startOfDay(lease.importHandover.rentFrom)
      : null;

    const billIds: string[] = [];
    const processLimit = options.forTermination
      ? Number.POSITIVE_INFINITY
      : BILLING_CATCH_UP_LIMIT;
    let processed = 0;
    while (!cursor.isAfter(bound, 'day') && processed < processLimit) {
      if (!rentFrom || !cursor.isBefore(rentFrom, 'day')) {
        const statementId = randomUUID();
        const bills = await this.createBillsForBillingDate(
          lease,
          cursor.toDate(),
          manager,
          statementId,
        );
        const agreement = rentChangesForVersion(lease).find(
          (change) =>
            change.previousDepositAmount === undefined &&
            change.depositAmount !== undefined &&
            change.effectiveDate === dateKeyOf(cursor.toDate()),
        );
        if (agreement?.depositAmount !== undefined) {
          const plan = await this.contractDeposits.preview(
            manager,
            lease,
            agreement.depositAmount,
          );
          const id = await this.contractDeposits.apply(manager, lease, plan, {
            id: agreement.id,
            userId: agreement.operatorId,
            reason: agreement.reason,
            date: cursor.toDate(),
          });
          if (id) billIds.push(id);
        }
        billIds.push(...bills.map((bill) => bill.id));
      }
      cursor = nextLeaseBillingDate(lease, cursor.toDate());
      processed += 1;
    }
    billIds.push(
      ...(await this.leaseCharges.generate(
        lease,
        manager,
        options.forTermination ? bound.toDate() : undefined,
      )),
    );
    if (processed || !lease.nextBillingDate)
      await this.billingCursor.advance(manager, lease.id, cursor.toDate());
    return { billIds: [...new Set(billIds)] };
  }

  /** 创建外部导入的未结应收，导入前已核销金额只作快照，不虚构收款流水。 */
  async createOpeningReceivable(
    input: {
      leaseId: string;
      depositType?: DepositType.ROOM;
      billType: string;
      name?: string;
      period: Date;
      dueDate: Date;
      amount: number;
      settledAmount: number;
      openingOffsetAmount?: number;
      operatorId: string;
    },
    manager: EntityManager,
  ): Promise<Bill> {
    const status =
      input.settledAmount === input.amount
        ? BillStatus.PAID
        : input.settledAmount > 0
          ? BillStatus.PARTIAL
          : BillStatus.UNPAID;
    const category = Object.values(BillCategory).find(
      (key) => receivableCategoryLabels[key] === input.billType,
    );
    if (!category) throw new BadRequestException('请选择有效的应收费用类型');
    const bill = await this.bills(manager).save({
      leaseId: input.leaseId,
      ref: await allocateBillRef(manager, input.period),
      name: input.name ?? input.billType,
      category,
      periodEnd: input.period,
      billingCycleStart: input.period,
      billingDate: input.period,
      periodStart: input.period,
      dueDate: input.dueDate,
      source: BillSource.HISTORY,
      depositType: input.depositType,
      status,
      totalAmount: input.amount,
      confirmedAmount: input.amount,
      paidAmount: input.settledAmount,
      openingPaidAmount: subMoney(
        input.settledAmount,
        input.openingOffsetAmount ?? 0,
      ),
      settlementOffsetAmount: input.openingOffsetAmount ?? 0,
      amountLockedAt: status === BillStatus.PAID ? new Date() : null,
      historicalRef: `OPENING-${input.operatorId}-${Date.now()}`,
      note: '外部导入，导入前已核销金额非当日现金流水',
    });
    if (input.depositType) {
      const deposits = await this.depositService.findByLeaseId(
        input.leaseId,
        manager,
      );
      const deposit = deposits.find((d) => d.type === input.depositType);
      if (!deposit || deposit.billId)
        throw new BadRequestException('期初押金应收无法唯一关联房租押金台账');
      await this.depositService.linkToBill(
        deposit.id,
        { billId: bill.id },
        manager,
      );
    }
    return bill;
  }

  /** 为所有生效（ACTIVE + EXPIRED 占用中）租约把出账推进到 today */
  async generateCurrentBills(
    today: Date = businessDateStart(),
    retryIds?: ReadonlySet<string>,
  ) {
    const failedIds: string[] = [];
    const leases = await this.leaseQueries.findActive({ fees: true });
    const billIds: string[] = [];
    for (const lease of leases) {
      if (retryIds && !retryIds.has(lease.id)) continue;
      const bills = await runBillingTarget(
        this.dataSource,
        'RECEIVABLE',
        lease.id,
        today,
        async () => {
          const result = await this.billUpTo(lease.id, { horizon: today });
          return result.billIds.map((billId) => ({ id: billId }));
        },
        failedIds,
      );
      billIds.push(...bills.map((bill) => bill.id));
    }
    return { failedIds, leaseCount: leases.length, billIds };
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
      businessDateStart(),
      async () => {
        const result = await this.billUpTo(failure.targetId);
        return result.billIds.map((billId) => ({ id: billId }));
      },
    );
  }

  /** 为账单录入水电读数：计算水电金额、PENDING→UNPAID、upsert 抄表读数 */
  async applyUtilityReadingToBill(
    billId: string,
    readings: UtilityReadingDto,
    manager?: EntityManager,
    statementId?: string,
  ): Promise<Bill> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.applyUtilityReadingToBill(
          billId,
          readings,
          transaction,
          statementId,
        ),
      );
    await lockBillMeters(manager, billId);
    await this.bills(manager).findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (bill.lease?.managementHandoverId)
      throw new BadRequestException('租约已交割，账单只供查阅');
    assertBillAmountEditable(bill);
    if (
      [BillStatus.VOID, BillStatus.WRITTEN_OFF, BillStatus.UNVERIFIED].includes(
        bill.status,
      )
    )
      throw new BadRequestException('该账单状态不允许补录或重算');
    if (bill.source === BillSource.HISTORY) return bill;
    if ((bill.paidAmount ?? 0) !== 0 && bill.status !== BillStatus.PENDING)
      throw new BadRequestException(
        '已收款账单请通过读数更正或账单调整操作并填写原因',
      );
    const meterType = utilityMeterType(bill);
    const months = bill.meterCycleMonths ?? CYCLE_MONTHS[bill.lease.rentCycle];
    const currentMonth = monthOf(bill.billingCycleStart);
    const opening = openingUsage(bill.lease, bill.billingCycleStart);
    const previousMonth = opening
      ? monthOf(opening.from)
      : monthShift(currentMonth, -months);
    const meter = await this.metersService.findOrCreateRoomMeter(
      bill.lease.roomId,
      meterType,
      manager,
    );
    const previous = await this.resolvePreviousReading(
      {
        leaseId: opening?.leaseId ?? bill.leaseId,
        meterId: meter.id,
        month: previousMonth,
        value: readings.previousReading,
        meterLabel: meterType === MeterType.WATER ? '水表' : '电表',
      },
      manager,
    );
    const current = await this.upsertMeterReading(
      {
        leaseId: bill.leaseId,
        meterId: meter.id,
        month: currentMonth,
        value: readings.currentReading,
      },
      manager,
    );
    const price =
      bill.meterUnitPrice ??
      (meterType === MeterType.WATER
        ? bill.lease.waterUnitPrice
        : bill.lease.powerUnitPrice);
    const amount = utilityAmount(
      billingValue(previous),
      billingValue(current),
      price,
    );
    if (statementId)
      await issueStatementItem(
        manager,
        bill.id,
        bill.leaseId,
        statementId,
        bill.dueDate ?? bill.billingCycleStart,
        amount,
      );
    await this.bills(manager).update(bill.id, {
      totalAmount: amount,
      confirmedAmount: amount,
      confirmation: AmountConfirmation.CONFIRMED,
      confirmationReason: null,
    });
    await this.bills(manager).update(bill.id, { status: BillStatus.UNPAID });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return this.bills(manager).findOne({
      where: { id: bill.id },
      relations: {},
    }) as Promise<Bill>;
  }

  /** 账单抄表上下文：上期水电读数回显（数据库未记录时为 null） */
  async getUtilityReadingContext(
    billId: string,
  ): Promise<UtilityReadingContextDto> {
    const bill = await this.bills().findOne({
      where: { id: billId },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (bill.lease?.managementHandoverId)
      throw new BadRequestException('租约已交割，账单只供查阅');
    // 与补录口径一致：本期 = 出账日所在月，上期 = 前推一个付款周期
    const months = bill.meterCycleMonths ?? CYCLE_MONTHS[bill.lease.rentCycle];
    const currentMonth = monthOf(bill.billingCycleStart);
    const opening = openingUsage(bill.lease, bill.billingCycleStart);
    const previousMonth = opening
      ? monthOf(opening.from)
      : monthShift(currentMonth, -months);
    const tenancy = { leaseId: opening?.leaseId ?? bill.leaseId };
    const meterType = utilityMeterType(bill);
    const meter = await this.metersService.findRoomMeter(
      bill.lease.roomId,
      meterType,
    );
    const previous = meter
      ? await findTenancyReadingAtMonth(
          this.dataSource,
          meter.id,
          previousMonth,
          tenancy,
        )
      : null;
    return {
      meterType,
      currentMonth: monthKeyOf(currentMonth),
      previousMonth: monthKeyOf(previousMonth),
      previousReading: previous ? billingValue(previous) : null,
    };
  }

  /** 同一租约本次确认的水电费用合开一张账单；每项通过事务保存点独立校验。 */
  async applyUtilityReadingsBatch(
    input: ApplyUtilityReadingsBatchDto,
  ): Promise<UtilityReadingBatchItemResultDto[]> {
    const fees = await this.bills().find({
      where: { id: In(input.items.map((item) => item.billId)) },
      select: { id: true, leaseId: true },
    });
    const leases = new Map(fees.map((fee) => [fee.id, fee.leaseId]));
    const groups = new Map<string, typeof input.items>();
    const results = new Map<string, UtilityReadingBatchItemResultDto>();
    for (const item of input.items) {
      const leaseId = leases.get(item.billId);
      if (!leaseId) {
        results.set(item.billId, {
          billId: item.billId,
          success: false,
          error: '费用不存在',
        });
        continue;
      }
      const group = groups.get(leaseId) ?? [];
      group.push(item);
      groups.set(leaseId, group);
    }
    for (const group of groups.values()) {
      const statementId = randomUUID();
      await this.dataSource.transaction(async (manager) => {
        for (const { billId, ...readings } of group) {
          try {
            await manager.transaction((tx) =>
              this.applyUtilityReadingToBill(billId, readings, tx, statementId),
            );
            results.set(billId, { billId, success: true });
          } catch (error) {
            if (!(
              error instanceof BadRequestException ||
              error instanceof NotFoundException
            ))
              throw error;
            results.set(billId, {
              billId,
              success: false,
              error: error.message,
            });
          }
        }
      });
    }
    return input.items.map((item) => results.get(item.billId)!);
  }

  /** 手工重出与定时补账共用租约锁。原单保留，只补该期该表的缺项。 */
  async retryUtility(billId: string) {
    return this.dataSource.transaction(async (manager) => {
      const repo = this.bills(manager);
      const original = await repo.findOneBy({ id: billId });
      if (
        original?.status === BillStatus.PENDING &&
        original.category === BillCategory.UTILITY
      ) {
        const result = await this.retryBillBilling(
          billId,
          manager,
          undefined,
          randomUUID(),
        );
        if (
          !result.statementId ||
          result.confirmation !== AmountConfirmation.CONFIRMED
        )
          throw new BadRequestException('请补齐并核对水电读数后重试');
        return result;
      }
      if (!original || original.status !== BillStatus.VOID)
        return this.retryBillBilling(billId, manager);
      const { leaseId, source, category, meterType, billingCycleStart } =
        original;
      if (
        !meterType ||
        category !== BillCategory.UTILITY ||
        ![BillSource.INITIAL, BillSource.PERIODIC].includes(source) ||
        original.adjustmentType ||
        original.supersededByCheckout
      )
        throw new BadRequestException('仅可重出已作废的原始水电费用');
      const locked = await lockLeaseRow(manager, leaseId);
      if (!locked || locked.managementHandoverId || !this.isBillable(locked))
        throw new BadRequestException('当前租约不能重新出账');
      const existing = await repo.findOneBy({
        leaseId,
        source,
        category,
        meterType,
        billingCycleStart,
        status: Not(BillStatus.VOID),
      });
      if (existing) return existing;
      const lease = await leaseWithBillingTerms(manager, leaseId);
      if (!lease) throw new NotFoundException('租约不存在');
      const periods = this.calculateBillingPeriods(lease, billingCycleStart);
      const { items } = await this.resolveUtilityItems(lease, periods, manager);
      const item = items.find((line) => line.meterType === meterType);
      if (
        !item ||
        item.amount == null ||
        !startOfDay(periods.postpaid.start).isSame(
          startOfDay(original.periodStart),
          'day',
        ) ||
        !startOfDay(periods.postpaid.end).isSame(
          startOfDay(original.periodEnd),
          'day',
        )
      )
        throw new BadRequestException('请核对原账期和水电读数后重试');
      const [replacement] = await this.persistBills(
        lease,
        billingCycleStart,
        [item],
        manager,
        randomUUID(),
      );
      if (!replacement)
        throw new BadRequestException('该期已有费用，请刷新核对');
      return replacement;
    });
  }

  /** 按已有抄表读数重算账单水电条目；读数不足或倒退时保持原状 */
  async retryBillBilling(
    billId: string,
    manager?: EntityManager,
    correction?: { reason: string; userId: string },
    statementId?: string,
  ): Promise<Bill> {
    if (!manager)
      return this.dataSource.transaction((transaction) =>
        this.retryBillBilling(billId, transaction, correction, statementId),
      );
    await lockBillMeters(manager, billId);
    await this.bills(manager).findOne({
      where: { id: billId },
      lock: { mode: 'pessimistic_write' },
    });
    const bill = await this.bills(manager).findOne({
      where: { id: billId },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    if (bill.lease?.managementHandoverId)
      throw new BadRequestException('租约已交割，账单只供查阅');
    if (!correction && statementId && bill.statementId) return bill;
    if (!correction) assertBillAmountEditable(bill);
    if (
      [BillStatus.VOID, BillStatus.WRITTEN_OFF, BillStatus.UNVERIFIED].includes(
        bill.status,
      )
    )
      throw new BadRequestException('该账单状态不允许补录或重算');
    if (bill.source === BillSource.HISTORY) return bill;
    if (bill.category !== BillCategory.UTILITY) return bill;
    if (bill.supersededByCheckout) return bill;
    const value = await this.measureUtilityBill(
      manager,
      bill,
      bill.lease,
      bill.meterUnitPrice ??
        (utilityMeterType(bill) === MeterType.WATER
          ? bill.lease.waterUnitPrice
          : bill.lease.powerUnitPrice),
    );
    if (bill.confirmation === AmountConfirmation.CONFIRMED) {
      if (!correction || value.amount === null) return bill;
      return this.differences.correctMeterAmount(
        manager,
        bill,
        value.amount,
        correction,
        statementId,
      );
    }
    if (statementId && value.amount !== null)
      await issueStatementItem(
        manager,
        bill.id,
        bill.leaseId,
        statementId,
        bill.dueDate ?? bill.billingCycleStart,
        value.amount,
      );
    await this.bills(manager).update(bill.id, {
      totalAmount: value.amount,
      confirmedAmount: value.amount,
      confirmation: value.confirmation,
      confirmationReason: value.confirmationReason,
      revision: (bill.revision ?? 0) + 1,
    });
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    const updated = await this.bills(manager).findOne({
      where: { id: bill.id },
      relations: {},
    });
    return updated as Bill;
  }

  /** 仅重算使用更正前后月份读数的该租约分表费用，同次更正的差额共用新账单。 */
  async recalculateReadingCharges(
    reading: MeterReading,
    meterType: MeterType,
    manager: EntityManager,
    correction: { reason: string; userId: string },
  ) {
    if (!reading.leaseId) return [];
    const lease = await requireLockedLease(manager, reading.leaseId);
    const months = new Set([
      monthKeyOf(reading.month),
      monthKeyOf(reading.previousMonth ?? reading.month),
    ]);
    const agreement = {
      meterType,
      source: In([BillSource.INITIAL, BillSource.PERIODIC]),
      status: Not(
        In([BillStatus.VOID, BillStatus.WRITTEN_OFF, BillStatus.UNVERIFIED]),
      ),
      supersededByCheckout: false,
    };
    const fees = await this.bills(manager).find({
      where: [
        { ...agreement, leaseId: lease.id },
        { ...agreement, lease: { renewedFromLeaseId: lease.id } },
      ],
      relations: { lease: true },
      order: { billingCycleStart: 'ASC', id: 'ASC' },
    });
    const statementId = randomUUID();
    const changed: string[] = [];
    for (const fee of fees) {
      const current = monthOf(fee.billingCycleStart);
      const opening = openingUsage(fee.lease ?? lease, fee.billingCycleStart);
      if (fee.leaseId !== lease.id && opening?.leaseId !== lease.id) continue;
      const previous = opening
        ? monthOf(opening.from)
        : monthShift(
            current,
            -(fee.meterCycleMonths ?? CYCLE_MONTHS[lease.rentCycle]),
          );
      if (!months.has(monthKeyOf(current)) && !months.has(monthKeyOf(previous)))
        continue;
      const updated = await this.retryBillBilling(
        fee.id,
        manager,
        correction,
        statementId,
      );
      if (updated.id !== fee.id || updated.totalAmount !== fee.totalAmount)
        changed.push(updated.id);
    }
    return changed;
  }

  /** 以该费用出账时的付款周期取读数，复用换表衔接与舍入规则。 */
  async measureUtilityBill(
    manager: EntityManager,
    bill: Bill,
    lease: Lease,
    price: number,
  ) {
    const readings = await this.findUtilityReadingsForBillingDate(
      lease,
      bill.billingCycleStart,
      manager,
      bill.meterCycleMonths ?? CYCLE_MONTHS[lease.rentCycle],
    );
    return utilityMeterType(bill) === MeterType.WATER
      ? resolveUtilityAmount(
          readings.previousWater,
          readings.currentWater,
          price,
        )
      : resolveUtilityAmount(
          readings.previousPower,
          readings.currentPower,
          price,
        );
  }

  private bills(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Bill);
  }

  /**
   * 查询出账读数：本期 = 出账日所在月的读数，上期 = 前推一个付款周期（N 个月）的读数，
   * 均限本租约归属；不再按时间区间对齐。同时返回分表存在性，供「按表计费读数未齐不出账」判定。
   * 导入租约仅 METERED 模式的表纳入按表计费（INCLUDED/FIXED 不出水电条目）。
   */
  private async findUtilityReadingsForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager?: EntityManager,
    months = billingMonthsOn(
      lease,
      previousLeaseBillingDate(lease, billingDate).toDate(),
    ),
  ): Promise<BillingReadings> {
    const currentMonth = monthOf(billingDate);
    const opening = openingUsage(lease, billingDate);
    const previousMonth = opening
      ? monthOf(opening.from)
      : monthShift(currentMonth, -months);
    const previousTenancy = { leaseId: opening?.leaseId ?? lease.id };
    const tenancy = { leaseId: lease.id };
    const result: BillingReadings = {
      previousWater: null,
      currentWater: null,
      previousPower: null,
      currentPower: null,
    };
    const handover = lease.importHandover;
    const waterMeter =
      !handover || handover.waterBillingMode === 'METERED'
        ? await this.metersService.findRoomMeter(
            lease.roomId,
            MeterType.WATER,
            manager,
          )
        : null;
    const powerMeter =
      !handover || handover.powerBillingMode === 'METERED'
        ? await this.metersService.findRoomMeter(
            lease.roomId,
            MeterType.POWER,
            manager,
          )
        : null;
    if (waterMeter) {
      result.previousWater = await findTenancyReadingAtMonth(
        manager ?? this.dataSource,
        waterMeter.id,
        previousMonth,
        previousTenancy,
      );
      result.currentWater = await findTenancyReadingAtMonth(
        manager ?? this.dataSource,
        waterMeter.id,
        currentMonth,
        tenancy,
      );
    }
    if (powerMeter) {
      result.previousPower = await findTenancyReadingAtMonth(
        manager ?? this.dataSource,
        powerMeter.id,
        previousMonth,
        previousTenancy,
      );
      result.currentPower = await findTenancyReadingAtMonth(
        manager ?? this.dataSource,
        powerMeter.id,
        currentMonth,
        tenancy,
      );
    }
    return result;
  }

  /** 待首款租约只生成首期账单，生效租约生成周期账单，终止结算允许完整补账。 */
  private isBillable(lease: Lease): boolean {
    if (
      lease.status === LeaseStatus.TERMINATED ||
      !!lease.terminatedAt ||
      (lease.legacyStage && TRANSFER_OUT_STAGES.includes(lease.legacyStage))
    )
      return false;
    const handover = lease.importHandover;
    if (
      handover &&
      (handover.managementStatus !== 'MANAGED' || !handover.rentFrom)
    )
      return false;
    return true;
  }

  private async billingLeadDays(manager: EntityManager): Promise<number> {
    const state = (
      await manager.query<{ billingLeadDays: number }[]>(
        'SELECT "billingLeadDays" FROM apartment_settings',
      )
    )[0];
    return state?.billingLeadDays ?? DEFAULT_BILLING_LEAD_DAYS;
  }

  /** 仅由已锁定、核验无收付和后续业务的待入住编辑调用。 */
  async rebuildInitial(
    manager: EntityManager,
    leaseId: string,
    depositAmount: number,
  ) {
    await this.depositService.unlinkUnpaidInitial(manager, leaseId);
    await manager.getRepository(Bill).delete({
      leaseId,
      source: BillSource.INITIAL,
      status: BillStatus.UNPAID,
      paidAmount: 0,
    });
    await manager.query(
      'DELETE FROM bill_statements s WHERE s."leaseId"=$1 AND NOT EXISTS (SELECT FROM bill_statement_items i WHERE i."statementId"=s.id)',
      [leaseId],
    );
    await this.depositService.setContractAmount(
      leaseId,
      depositAmount,
      manager,
    );
    await this.billUpTo(leaseId, { manager });
  }
  /** 序列首日出账日：startDate 对齐的首个周期日；迁入租约钳到 rentFrom 起首个周期日 */
  private firstBillingDate(lease: Lease): Date {
    return rentMonthStart(
      lease.billingAnchorDate ?? lease.startDate,
      firstBillingMonthIndex(lease),
    ).toDate();
  }

  /** 待首款只出首期；其他状态按当前出账提前期推进，且不超过固定租期。 */
  private billingBound(lease: Lease, horizon: Date): Date {
    if (lease.legacyStage === LegacyLeaseStage.PENDING_PAYMENT)
      return startOfDay(lease.startDate).toDate();
    const leaseEnd = lease.endDate ? startOfDay(lease.endDate) : null;
    if (
      (lease.status !== LeaseStatus.EXPIRED || !!lease.terminatedAt) &&
      leaseEnd &&
      startOfDay(horizon).isAfter(leaseEnd, 'day')
    )
      return leaseEnd.toDate();
    return startOfDay(horizon).toDate();
  }

  /** 同一出账周期逐项补齐账单，金额未确认仅挂起对应水电单。 */
  private async createBillsForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager: EntityManager,
    statementId: string,
  ): Promise<Bill[]> {
    const billingDay = startOfDay(billingDate).toDate();
    const periods = this.calculateBillingPeriods(lease, billingDate);
    const hasPostpaid =
      !!openingUsage(lease, billingDate) ||
      startOfDay(billingDate).isAfter(startOfDay(lease.startDate), 'day');
    const { items, pendingDeposits } = await this.computeReceivableDrafts(
      lease,
      periods,
      hasPostpaid,
      manager,
    );
    const bills = await this.persistBills(
      lease,
      billingDay,
      items,
      manager,
      statementId,
    );
    // 押金台账直接关联对应账单。
    if (pendingDeposits.length > 0)
      await this.linkDepositRecords(bills, pendingDeposits, manager);
    return bills;
  }

  /** 是否首期出账日：出账日等于序列首日（导入租约押金迁入时已收齐，不并押金条目） */
  private isFirstBillingDate(lease: Lease, billingDay: Date): boolean {
    const handover = lease.importHandover;
    const start = startOfDay(lease.billingAnchorDate ?? lease.startDate);
    const signedBeforeMoveIn =
      !handover ||
      handover.occupancy === '待入住' ||
      start.format('YYYY-MM-DD') > handover.cutoffDate;
    return signedBeforeMoveIn && startOfDay(billingDay).isSame(start, 'day');
  }

  /** 计算本周期应收费用，逐项保存时各自确定确认状态。 */
  private async computeReceivableDrafts(
    lease: Lease,
    periods: BillingPeriods,
    hasPostpaid: boolean,
    manager: EntityManager,
  ): Promise<{
    items: Array<Partial<ReceivableDraft>>;
    pendingDeposits: Deposit[];
  }> {
    const items = buildPrepaidItems(lease, periods);
    const deposit = this.isFirstBillingDate(lease, periods.prepaid.start)
      ? await this.buildDepositItems(lease, manager)
      : { items: [], deposits: [] };
    items.push(...deposit.items);
    if (!hasPostpaid)
      return {
        items,
        pendingDeposits: deposit.deposits,
      };
    const utility = await this.resolveUtilityItems(lease, periods, manager);
    items.push(...utility.items);
    return {
      items,
      pendingDeposits: deposit.deposits,
    };
  }

  /**
   * 首期账单的押金条目：签约/激活场景按租约押金字段建台账记录（金额 > 0 时），
   * 续租结转场景（已有未关联账单的台账记录）按「押金额 − 已收（结转）」差额出条目；
   * 已关联账单的押金跳过（幂等），既有迁入台账按期初快照接续，未出首期的提前签约补出押金差额。
   * 返回待关联的台账记录，供账单落库后回写 billId。
   */
  private async buildDepositItems(
    lease: Lease,
    manager: EntityManager,
  ): Promise<{ items: Array<Partial<ReceivableDraft>>; deposits: Deposit[] }> {
    const deposits = (
      await this.depositService.findByLeaseId(lease.id, manager)
    ).filter((deposit) => deposit.type === DepositType.ROOM);
    if (deposits.length === 0 && lease.depositAmount > 0) {
      deposits.push(
        await this.depositService.create(
          {
            leaseId: lease.id,
            type: DepositType.ROOM,
            amount: lease.depositAmount,
          },
          manager,
        ),
      );
    }
    const periodStart = startOfDay(lease.startDate).toDate();
    // 押金条目账期：固定期限取整个租期，不定期租约（无结束日）取起租日当天
    const periodEnd = lease.endDate
      ? startOfDay(lease.endDate).toDate()
      : periodStart;
    const items: Array<Partial<ReceivableDraft>> = [];
    const pending: Deposit[] = [];
    for (const deposit of deposits) {
      if (deposit.billId) continue;
      const outstanding = subMoney(deposit.amount, deposit.paidAmount);
      if (outstanding <= 0) continue;
      pending.push(deposit);
      items.push({
        category: BillCategory.DEPOSIT,
        depositType: deposit.type,
        name: DEPOSIT_ITEM_NAMES.ROOM,
        amount: outstanding,
        periodStart,
        periodEnd,
      });
    }
    return { items, deposits: pending };
  }

  /** 首期账单落库后回写押金台账关联（billId），条目按押金类型匹配 */
  private async linkDepositRecords(
    bills: Bill[],
    deposits: Deposit[],
    manager: EntityManager,
  ): Promise<void> {
    for (const deposit of deposits) {
      const item = bills.find(
        (candidate) =>
          candidate.category === BillCategory.DEPOSIT &&
          candidate.depositType === deposit.type,
      );
      if (!item) continue;
      await this.depositService.linkToBill(
        deposit.id,
        { billId: item.id },
        manager,
      );
    }
  }

  /** 水电分别计算金额与确认状态，缺失或异常读数只影响对应费用。 */
  private async resolveUtilityItems(
    lease: Lease,
    periods: BillingPeriods,
    manager: EntityManager,
  ): Promise<{
    items: Array<Partial<ReceivableDraft>>;
  }> {
    const readings = await this.findUtilityReadingsForBillingDate(
      lease,
      periods.prepaid.start,
      manager,
    );
    const handover = lease.importHandover;
    const lines = [
      {
        meterType: MeterType.WATER,
        name: UTILITY_ITEM_NAMES.WATER,
        billable: !handover || handover.waterBillingMode === 'METERED',
        previous: readings.previousWater,
        current: readings.currentWater,
        price: datedTermOn(
          periods.prepaid.start,
          'waterUnitPrice',
          lease.waterUnitPrice,
          rentChangesForVersion(lease),
        ),
      },
      {
        meterType: MeterType.POWER,
        name: UTILITY_ITEM_NAMES.POWER,
        billable: !handover || handover.powerBillingMode === 'METERED',
        previous: readings.previousPower,
        current: readings.currentPower,
        price: datedTermOn(
          periods.prepaid.start,
          'powerUnitPrice',
          lease.powerUnitPrice,
          rentChangesForVersion(lease),
        ),
      },
    ].filter((line) => line.billable);
    const resolved = lines.map((line) => ({
      meterType: line.meterType,
      name: line.name,
      ...resolveUtilityAmount(line.previous, line.current, line.price),
    }));
    return {
      items: resolved.map(
        ({ meterType, name, amount, confirmation, confirmationReason }) => ({
          meterType,
          category: BillCategory.UTILITY,
          name,
          amount,
          confirmation,
          confirmationReason,
          periodStart: periods.postpaid.start,
          periodEnd: periods.postpaid.end,
        }),
      ),
    };
  }

  /** 同次确认的费用共用账单，待抄费用保留为待确认明细。 */
  private async persistBills(
    lease: Lease,
    billingDay: Date,
    items: Array<Partial<ReceivableDraft>>,
    manager: EntityManager,
    statementId: string,
  ): Promise<Bill[]> {
    const source = this.isFirstBillingDate(lease, billingDay)
      ? BillSource.INITIAL
      : BillSource.PERIODIC;
    const leadDays = await this.billingLeadDays(manager);
    const issueDate =
      lease.legacyStage === LegacyLeaseStage.PENDING_PAYMENT
        ? businessDateStart()
        : startOfDay(billingDay).subtract(leadDays, 'day').toDate();
    const bills: Bill[] = [];
    for (const item of items) {
      // 作废后重出只补缺少的费用，保留同账期已收款的其他应收。
      const cycle = {
        leaseId: lease.id,
        billingCycleStart: billingDay,
        status: Not(BillStatus.VOID),
      };
      const original = {
        ...cycle,
        source,
        category: item.category,
        ...(item.meterType
          ? { meterType: item.meterType }
          : item.depositType
            ? { depositType: item.depositType }
            : { name: item.name }),
      };
      const matching = [
        original,
        ...(item.category === BillCategory.FEE
          ? [{ ...cycle, addedFeeName: item.name }]
          : []),
      ];
      const month = startOfDay(billingDay);
      const historical = {
        leaseId: lease.id,
        source: BillSource.HISTORY,
        status: In([BillStatus.PAID, BillStatus.PARTIAL, BillStatus.UNPAID]),
        category: item.category,
        billingCycleStart: Between(
          month.startOf('month').toDate(),
          month.endOf('month').toDate(),
        ),
        ...(item.category === BillCategory.RENT ? {} : { name: item.name }),
      };
      const existing = await this.bills(manager).findOneBy(
        lease.importHandover
          ? [...matching, historical]
          : matching.length === 1
            ? original
            : matching,
      );
      if (existing) continue;
      const bill = await createReceivable(
        manager,
        {
          statementId,
          leaseId: lease.id,
          source,
          termsVersionId: lease.termsVersionId,
          meterCycleMonths: item.meterType
            ? billingMonthsOn(
                lease,
                previousLeaseBillingDate(lease, billingDay).toDate(),
              )
            : undefined,
          meterUnitPrice: item.meterType
            ? item.meterType === MeterType.WATER
              ? datedTermOn(
                  billingDay,
                  'waterUnitPrice',
                  lease.waterUnitPrice,
                  rentChangesForVersion(lease),
                )
              : datedTermOn(
                  billingDay,
                  'powerUnitPrice',
                  lease.powerUnitPrice,
                  rentChangesForVersion(lease),
                )
            : undefined,
          billingDate: issueDate,
          billingCycleStart: billingDay,
          dueDate: paymentDateOf(
            billingDay,
            datedTermOn(
              billingDay,
              'paymentDay',
              lease.paymentDay,
              rentChangesForVersion(lease),
            ),
          ),
        },
        item,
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
      bills.push(bill);
    }
    return bills;
  }

  /** 同表计同归属域同月份已存在读数则幂等/报错，否则创建 */
  private async upsertMeterReading(
    data: {
      meterId: string;
      leaseId: string;
      month: Date;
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

  /**
   * 解析上期读数：请求携带时登记（upsert）；省略时取数据库该期已有读数，
   * 数据库也无记录时拒绝，提示先补录上期读数。
   */
  private async resolvePreviousReading(
    input: {
      leaseId: string;
      meterId: string;
      month: Date;
      value?: number;
      meterLabel: string;
    },
    manager: EntityManager,
  ): Promise<MeterReading> {
    if (input.value !== undefined)
      return this.upsertMeterReading(
        {
          leaseId: input.leaseId,
          meterId: input.meterId,
          month: input.month,
          value: input.value,
        },
        manager,
      );
    const existing = await findTenancyReadingAtMonth(
      manager ?? this.dataSource,
      input.meterId,
      input.month,
      { leaseId: input.leaseId },
    );
    if (!existing)
      throw new BadRequestException(
        `上期${input.meterLabel}读数未记录，请先在抄表记录中补录`,
      );
    return existing;
  }
}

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
          amount: null,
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
      amount: null,
      confirmation: AmountConfirmation.INVALID_READING,
      confirmationReason: error.message,
    };
  }
}

/** 仅允许有明确表计类型的水电费用参与抄表。 */
function utilityMeterType(
  bill: Pick<Bill, 'category' | 'meterType'>,
): MeterType {
  if (bill.category !== BillCategory.UTILITY || !bill.meterType)
    throw new BadRequestException('该费用没有关联可补录的表计');
  return bill.meterType;
}
