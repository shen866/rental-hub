import { LeaseChargesService } from './lease-charges.service';
import {
  businessDateStart,
  startOfDay,
  monthOf,
  monthShift,
  monthKeyOf,
} from '../../../common/utils/date.util';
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
import { billDisplayNameOf, depositItemNameOf } from '../utils/bill-name';
import { allocateBillRef } from '../utils/bill-ref';
import { subMoney } from '../../../common/utils/money.util';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { MetersService } from '../../apartments';
import { Deposit, DepositType } from '../../leases/entities/deposit.entity';
import { DepositService, LeaseBillingCursorService } from '../../leases';
import { LeaseFeeCategory } from '../../leases/entities/lease-fee.entity';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { BILLING_CATCH_UP_LIMIT } from '../../../shared/billing-catch-up';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { lockBillMeters } from '../utils/lock-meter-bills';
import { recordBillAudit, billSnapshot } from '../utils/bill-audit';
import {
  AmountConfirmation,
  BillCategory,
  BillItem,
  DEPOSIT_ITEM_NAMES,
  UTILITY_ITEM_NAMES,
} from '../entities/bill-item.entity';
import { MeterReading, MeterType } from '../entities/meter-reading.entity';
import {
  ApplyUtilityReadingsBatchDto,
  UtilityReadingBatchItemResultDto,
} from '../dto/utility-reading-batch.dto';
import { UtilityReadingContextDto } from '../dto/utility-reading.dto';
import { PaymentsService } from './payments.service';
import {
  findTenancyReadingAtMonth,
  type UtilityReadings,
} from '../../../common/utils/meter-readings';
import type { RequiredReadingMonth } from '../../../common/utils/reading-task-status';
import { SystemState } from '../../setup/entities/system-state.entity';

const DEFAULT_BILLING_LEAD_DAYS = 7;

function paymentDateOf(periodStart: Date, paymentDay: number): Date {
  const month = startOfDay(periodStart).startOf('month');
  return month.date(Math.min(paymentDay, month.daysInMonth())).toDate();
}

/** 水电用量入参；上期读数省略时取数据库中该期的已有读数 */
export type UtilityReadingInput = {
  previousWater?: number;
  currentWater: number;
  previousPower?: number;
  currentPower: number;
};

type UtilityAmountInput = {
  previousWater: number;
  currentWater: number;
  previousPower: number;
  currentPower: number;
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
type BillingReadings = UtilityReadings & {
  hasWaterMeter: boolean;
  hasPowerMeter: boolean;
};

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
    ...(lease.managementFee > 0
      ? [
          {
            category: BillCategory.FEE,
            name: '管理费',
            amount: lease.managementFee,
            periodStart: periods.prepaid.start,
            periodEnd: periods.prepaid.end,
          },
        ]
      : []),
    ...(lease.fees ?? []).map((fee) => ({
      category:
        fee.type === LeaseFeeCategory.OTHER
          ? BillCategory.OTHER
          : BillCategory.FEE,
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
    private readonly billingCursor: LeaseBillingCursorService,
    private readonly metersService: MetersService,
    private readonly outbox: OutboxPublisher,
    private readonly leaseCharges: LeaseChargesService,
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

  /**
   * 下一个待出账日：出账游标指向的日期（游标为空回落序列首日，与出账懒收养一致）。
   * 已出账的周期日游标已越过、不再返回；游标停在缺读数的出账日时原样返回
   * （可能早于今天），供抄表任务的出账倒计时与逾期判断使用。
   */
  getPendingBillingDate(lease: Lease): Date {
    return lease.nextBillingDate ?? this.firstBillingDate(lease);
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
   * 查询出账读数：本期 = 出账日所在月的读数，上期 = 前推一个付款周期（N 个月）的读数，
   * 均限本租约归属；不再按时间区间对齐。同时返回分表存在性，供「按表计费读数未齐不出账」判定。
   * 导入租约仅 METERED 模式的表纳入按表计费（INCLUDED/FIXED 不出水电条目）。
   */
  private async findUtilityReadingsForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager?: EntityManager,
  ): Promise<BillingReadings> {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const currentMonth = monthOf(billingDate);
    const previousMonth = monthShift(currentMonth, -months);
    const tenancy = { leaseId: lease.id };
    const result: BillingReadings = {
      previousWater: null,
      currentWater: null,
      previousPower: null,
      currentPower: null,
      hasWaterMeter: false,
      hasPowerMeter: false,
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
      result.hasWaterMeter = true;
      result.previousWater = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        waterMeter.id,
        previousMonth,
        tenancy,
      );
      result.currentWater = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        waterMeter.id,
        currentMonth,
        tenancy,
      );
    }
    if (powerMeter) {
      result.hasPowerMeter = true;
      result.previousPower = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        powerMeter.id,
        previousMonth,
        tenancy,
      );
      result.currentPower = await findTenancyReadingAtMonth(
        this.meterReadings(manager),
        powerMeter.id,
        currentMonth,
        tenancy,
      );
    }
    return result;
  }

  /**
   * 出账唯一入口（定时/手动/签约/激活/退租共用）：把租约出账推进到 horizon（缺省今天）。
   * 游标主幂等：账单与游标推进同事务提交，重复调用自然空转；
   * 存在性检查仅作作废回滚窗口的兜底。上界：ACTIVE 固定期限钳 endDate，EXPIRED/不定期钳 horizon。
   * 统一口径：水电按表计费的租约未完成抄表无法出账——游标停在缺读数的出账日，
   * 抄表补齐读数后由抄表入口自动续出；ignoreReadings 供退租结算绕过。
   * 日常调用最多补 12 期且不接受 TERMINATING；forTermination 仅由终止结算传入，
   * 允许 TERMINATING 并完整推进到 horizon，避免未收敛账期随租约进入终态。
   */
  async billUpTo(
    leaseId: string,
    options?: {
      horizon?: Date;
      manager?: EntityManager;
      ignoreReadings?: boolean;
      forTermination?: boolean;
    },
  ): Promise<{ billIds: string[] }> {
    if (!options?.manager) {
      return this.dataSource.transaction((transaction) =>
        this.billUpTo(leaseId, { ...options, manager: transaction }),
      );
    }
    const manager = options.manager;
    const locked = await manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!locked || !this.isBillable(locked, options.forTermination))
      return { billIds: [] };
    // 行锁与关联加载分两步：Postgres 不允许对 LEFT JOIN 可空侧加 FOR UPDATE
    const lease = await manager.getRepository(Lease).findOne({
      where: { id: leaseId },
      relations: { fees: true, room: { apartment: true } },
    });
    if (!lease) return { billIds: [] };

    // 懒收养：游标为空时按序列首日（≥ 迁入 rentFrom）初始化，存量数据无需回填迁移
    let cursor = startOfDay(
      lease.nextBillingDate ?? this.firstBillingDate(lease),
    );
    const leadDays =
      lease.status === LeaseStatus.PENDING_PAYMENT
        ? 0
        : await this.billingLeadDays(manager);
    const horizon = startOfDay(options?.horizon ?? businessDateStart()).add(
      leadDays,
      'day',
    );
    const bound = startOfDay(this.billingBound(lease, horizon.toDate()));
    const months = CYCLE_MONTHS[lease.rentCycle];
    const rentFrom = lease.importHandover?.rentFrom
      ? startOfDay(lease.importHandover.rentFrom)
      : null;
    let index = Math.max(0, rentalMonthIndex(lease.startDate, cursor.toDate()));

    const billIds: string[] = [];
    const processLimit = options.forTermination
      ? Number.POSITIVE_INFINITY
      : BILLING_CATCH_UP_LIMIT;
    let processed = 0;
    while (!cursor.isAfter(bound, 'day') && processed < processLimit) {
      if (!rentFrom || !cursor.isBefore(rentFrom, 'day')) {
        const { bill, created, blockedByReadings } =
          await this.createBillForBillingDate(lease, cursor.toDate(), manager, {
            ignoreReadings: options?.ignoreReadings,
          });
        // 按表计费读数未齐：不出账且游标停在本次出账日，读数补齐后从这里续出
        if (blockedByReadings) break;
        if (bill && created) billIds.push(bill.id);
      }
      index += months;
      cursor = rentMonthStart(lease.startDate, index);
      processed += 1;
    }
    billIds.push(
      ...(await this.leaseCharges.generate(lease, manager, horizon.toDate())),
    );
    await this.billingCursor.advance(manager, lease.id, cursor.toDate());
    return { billIds: [...new Set(billIds)] };
  }

  /** 待首款租约只生成首期账单，生效租约生成周期账单，终止结算允许完整补账。 */
  private isBillable(lease: Lease, forTermination = false): boolean {
    if (
      [
        LeaseStatus.DRAFT,
        LeaseStatus.TERMINATED,
        LeaseStatus.TERMINATED_EARLY,
        LeaseStatus.RENEWED,
        LeaseStatus.VOID,
      ].includes(lease.status) ||
      (lease.status === LeaseStatus.TERMINATING && !forTermination)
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
    const state = await manager.getRepository(SystemState).findOne({
      where: { key: 'default' },
    });
    return state?.billingLeadDays ?? DEFAULT_BILLING_LEAD_DAYS;
  }

  /** 序列首日出账日：startDate 对齐的首个周期日；迁入租约钳到 rentFrom 起首个周期日 */
  private firstBillingDate(lease: Lease): Date {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const rentFrom = lease.importHandover?.rentFrom
      ? startOfDay(lease.importHandover.rentFrom)
      : null;
    let index = 0;
    let cursor = rentMonthStart(lease.startDate, index);
    while (rentFrom && cursor.isBefore(rentFrom, 'day')) {
      index += months;
      cursor = rentMonthStart(lease.startDate, index);
    }
    return cursor.toDate();
  }

  /** 待首款只出首期；其他状态按当前出账提前期推进，且不超过固定租期。 */
  private billingBound(lease: Lease, horizon: Date): Date {
    if (lease.status === LeaseStatus.PENDING_PAYMENT)
      return startOfDay(lease.startDate).toDate();
    const leaseEnd = lease.endDate ? startOfDay(lease.endDate) : null;
    if (
      lease.status !== LeaseStatus.EXPIRED &&
      leaseEnd &&
      startOfDay(horizon).isAfter(leaseEnd, 'day')
    )
      return leaseEnd.toDate();
    return startOfDay(horizon).toDate();
  }

  /**
   * 为指定出账日生成账单（存在性兜底）：同租约同出账日已有未作废且含非押金条目的账单则跳过
   * （存量导入接续水电账单无租金条目，不能视为已生成）。统一口径：每租约每出账日一张
   * 周期账单 = 预付下期房租/费用 + 后付上期水电，首期账单另并入押金条目；
   * 水电按表计费的租约未完成抄表无法出账，返回 blockedByReadings 由 billUpTo 保持游标
   * 待读数补齐；ignoreReadings 供退租结算等必须补齐账单序列的场景绕过；
   * 读数倒退（已抄但异常）仍置 PENDING 出账待人工修正。
   */
  private async createBillForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager: EntityManager,
    options?: { ignoreReadings?: boolean },
  ): Promise<{
    bill: Bill | null;
    created: boolean;
    blockedByReadings: boolean;
  }> {
    const billingDay = startOfDay(billingDate).toDate();
    const existing = await this.findExistingPeriodicBill(
      lease.id,
      billingDay,
      manager,
    );
    if (existing)
      return { bill: existing, created: false, blockedByReadings: false };

    const periods = this.calculateBillingPeriods(lease, billingDate);
    const hasPostpaid = !startOfDay(billingDate).isSame(
      startOfDay(lease.startDate),
      'day',
    );
    const { items, status, readingsMissing, pendingDeposits } =
      await this.computeBillItems(lease, periods, hasPostpaid, manager);
    if (readingsMissing && !options?.ignoreReadings)
      return { bill: null, created: false, blockedByReadings: true };
    const bill = await this.persistBill(
      lease,
      billingDay,
      items,
      status,
      manager,
    );
    // 首期账单：回写押金台账与条目的关联（收款分摊与退租清算按条目定位）
    if (pendingDeposits.length > 0)
      await this.linkDepositRecords(bill, pendingDeposits, manager);
    return { bill, created: true, blockedByReadings: false };
  }

  /** 幂等检查：同租约同出账日已有未作废且含租金/费用条目的周期账单则视为已生成 */
  private async findExistingPeriodicBill(
    leaseId: string,
    billingDay: Date,
    manager: EntityManager,
  ): Promise<Bill | null> {
    const existingBills = await this.bills(manager).find({
      where: {
        leaseId,
        periodStart: billingDay,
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

  /** 是否首期出账日：出账日等于序列首日（导入租约押金迁入时已收齐，不并押金条目） */
  private isFirstBillingDate(lease: Lease, billingDay: Date): boolean {
    return (
      !lease.importHandover &&
      startOfDay(billingDay).isSame(startOfDay(this.firstBillingDate(lease)))
    );
  }

  /** 组装账单条目（预付租金/费用 + 后付水电 + 首期押金）并定出初始状态 */
  private async computeBillItems(
    lease: Lease,
    periods: BillingPeriods,
    hasPostpaid: boolean,
    manager: EntityManager,
  ): Promise<{
    items: Array<Partial<BillItem>>;
    status: BillStatus;
    readingsMissing: boolean;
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
        status: BillStatus.UNPAID,
        readingsMissing: false,
        pendingDeposits: deposit.deposits,
      };
    const utility = await this.resolveUtilityItems(lease, periods, manager);
    items.push(...utility.items);
    return {
      items,
      status: utility.status,
      readingsMissing: utility.readingsMissing,
      pendingDeposits: deposit.deposits,
    };
  }

  /**
   * 首期账单的押金条目：签约/激活场景按租约押金字段建台账记录（金额 > 0 时），
   * 续租结转场景（已有未关联账单的台账记录）按「押金额 − 已收（结转）」差额出条目；
   * 已关联账单的押金跳过（幂等），导入租约押金迁入时已视为收齐、不出条目。
   * 返回待关联的台账记录，供账单落库后回写 billId/itemId。
   */
  private async buildDepositItems(
    lease: Lease,
    manager: EntityManager,
  ): Promise<{ items: Array<Partial<BillItem>>; deposits: Deposit[] }> {
    if (lease.importHandover) return { items: [], deposits: [] };
    let deposits = await this.depositService.findByLeaseId(lease.id, manager);
    if (deposits.length === 0) {
      const created: Deposit[] = [];
      for (const [type, amount] of [
        [DepositType.ROOM, lease.depositAmount],
        [DepositType.KEY, lease.keyDepositAmount],
      ] as const) {
        if (amount > 0)
          created.push(
            await this.depositService.create(
              { leaseId: lease.id, type, amount },
              manager,
            ),
          );
      }
      deposits = created;
    }
    const periodStart = startOfDay(lease.startDate).toDate();
    // 押金条目账期：固定期限取整个租期，不定期租约（无结束日）取起租日当天
    const periodEnd = lease.endDate
      ? startOfDay(lease.endDate).toDate()
      : periodStart;
    const items: Array<Partial<BillItem>> = [];
    const pending: Deposit[] = [];
    for (const deposit of deposits) {
      if (deposit.billId) continue;
      const outstanding = subMoney(deposit.amount, deposit.paidAmount);
      if (outstanding <= 0) continue;
      pending.push(deposit);
      items.push({
        category: BillCategory.DEPOSIT,
        name:
          deposit.type === DepositType.ROOM
            ? DEPOSIT_ITEM_NAMES.ROOM
            : DEPOSIT_ITEM_NAMES.KEY,
        amount: outstanding,
        periodStart,
        periodEnd,
      });
    }
    return { items, deposits: pending };
  }

  /** 首期账单落库后回写押金台账关联（billId + itemId），条目按押金标准名称匹配 */
  private async linkDepositRecords(
    bill: Bill,
    deposits: Deposit[],
    manager: EntityManager,
  ): Promise<void> {
    for (const deposit of deposits) {
      const name =
        deposit.type === DepositType.ROOM
          ? DEPOSIT_ITEM_NAMES.ROOM
          : DEPOSIT_ITEM_NAMES.KEY;
      const item = (bill.items ?? []).find(
        (candidate) =>
          candidate.category === BillCategory.DEPOSIT &&
          candidate.name === name,
      );
      if (!item) continue;
      await this.depositService.linkToBill(
        deposit.id,
        { billId: bill.id, itemId: item.id },
        manager,
      );
    }
  }

  /**
   * 上期水电条目：读数齐全直接算金额；按表计费但读数未齐时 readingsMissing=true
   * 由调用方不出账（读数补齐后自动续出）；读数倒退按 0 出账待人工修正。
   * 条目生成范围：普通租约水/电均出条目（无表时 0 额待补录，与补读数流程衔接）；
   * 导入租约仅 METERED 模式出条目（INCLUDED/FIXED 不按表计费）。
   */
  private async resolveUtilityItems(
    lease: Lease,
    periods: BillingPeriods,
    manager: EntityManager,
  ): Promise<{
    items: Array<Partial<BillItem>>;
    status: BillStatus;
    readingsMissing: boolean;
  }> {
    const readings = await this.findUtilityReadingsForBillingDate(
      lease,
      periods.prepaid.start,
      manager,
    );
    const handover = lease.importHandover;
    const lines = [
      {
        name: UTILITY_ITEM_NAMES.WATER,
        billable: !handover || handover.waterBillingMode === 'METERED',
        metered: readings.hasWaterMeter,
        previous: readings.previousWater,
        current: readings.currentWater,
        price: lease.waterUnitPrice,
      },
      {
        name: UTILITY_ITEM_NAMES.POWER,
        billable: !handover || handover.powerBillingMode === 'METERED',
        metered: readings.hasPowerMeter,
        previous: readings.previousPower,
        current: readings.currentPower,
        price: lease.powerUnitPrice,
      },
    ].filter((line) => line.billable);
    const resolved = lines.map((line) => ({
      name: line.name,
      metered: line.metered,
      ...resolveUtilityAmount(line.previous, line.current, line.price),
    }));
    return {
      items: resolved.map(
        ({ name, amount, confirmation, confirmationReason }) => ({
          category: BillCategory.UTILITY,
          name,
          amount,
          confirmation,
          confirmationReason,
          periodStart: periods.postpaid.start,
          periodEnd: periods.postpaid.end,
        }),
      ),
      status: resolved.some(
        (line) => line.confirmation !== AmountConfirmation.CONFIRMED,
      )
        ? BillStatus.PENDING
        : BillStatus.UNPAID,
      // 统一口径：按表计费的表缺读数即未完成抄表，本期账单无法出账；
      // 表计缺失（非按表计费）或读数倒退（已抄但异常待人工修正）不在此列
      readingsMissing: resolved.some(
        (line) =>
          line.metered &&
          line.confirmation === AmountConfirmation.MISSING_READING,
      ),
    };
  }

  /** 落库账单与条目、回写总额状态，并发出 BillGenerated 领域事件 */
  private async persistBill(
    lease: Lease,
    billingDay: Date,
    items: Array<Partial<BillItem>>,
    status: BillStatus,
    manager: EntityManager,
  ): Promise<Bill> {
    // 名称中的周期段取租金条目的费用覆盖区间（跨月周期一目了然），缺失按出账月份
    const rentItem = items.find((item) => item.category === BillCategory.RENT);
    const leadDays = await this.billingLeadDays(manager);
    const issueDate =
      lease.status === LeaseStatus.PENDING_PAYMENT
        ? startOfDay(businessDateStart()).toDate()
        : startOfDay(billingDay).subtract(leadDays, 'day').toDate();
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        leaseId: lease.id,
        ref: await allocateBillRef(manager, issueDate),
        name: billDisplayNameOf({
          source: BillSource.PERIODIC,
          billingDate: billingDay,
          apartmentName: lease.room?.apartment?.name,
          roomNo: lease.room?.roomNo,
          periodStart: rentItem?.periodStart,
          periodEnd: rentItem?.periodEnd,
          depositItemName: depositItemNameOf(items),
        }),
        billingDate: issueDate,
        periodStart: billingDay,
        dueDate: paymentDateOf(billingDay, lease.paymentDay),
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

  /** 完工工单由租客承担时，生成独立维修应收账单。 */
  async createWorkOrderBill(
    leaseId: string,
    workOrderId: string,
    amount: number,
    description: string,
    manager: EntityManager,
  ): Promise<Bill> {
    const today = startOfDay(businessDateStart()).toDate();
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        leaseId,
        ref: await allocateBillRef(manager, today),
        name: description,
        billingDate: today,
        periodStart: today,
        dueDate: today,
        source: BillSource.WORK_ORDER,
        status: BillStatus.UNPAID,
        note: `工单 ${workOrderId}`,
      }),
    );
    await this.billItems(manager).save(
      this.billItems(manager).create({
        billId: bill.id,
        category: BillCategory.REPAIR,
        name: description,
        amount,
        periodStart: today,
        periodEnd: today,
      }),
    );
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return bill;
  }

  /** 创建切换日未结应收，历史已核销金额只作快照，不虚构收款流水。 */
  async createOpeningReceivable(
    input: {
      leaseId: string;
      billType: string;
      period: Date;
      dueDate: Date;
      amount: number;
      settledAmount: number;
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
    const bill = await this.bills(manager).save({
      leaseId: input.leaseId,
      ref: await allocateBillRef(manager, input.period),
      name: '历史未结账单',
      billingDate: input.period,
      periodStart: input.period,
      dueDate: input.dueDate,
      source: BillSource.HISTORY,
      status,
      totalAmount: input.amount,
      confirmedAmount: input.amount,
      paidAmount: input.settledAmount,
      openingPaidAmount: input.settledAmount,
      historicalRef: `OPENING-${input.operatorId}-${Date.now()}`,
      note: '期初迁入，历史已核销金额非当日现金流水',
    });
    const category =
      input.billType === '租金'
        ? BillCategory.RENT
        : input.billType === '水电费'
          ? BillCategory.UTILITY
          : input.billType === '管理费'
            ? BillCategory.FEE
            : input.billType === '维修费'
              ? BillCategory.REPAIR
              : BillCategory.OTHER;
    await this.billItems(manager).save({
      billId: bill.id,
      category,
      name: input.billType,
      amount: input.amount,
      periodStart: input.period,
      periodEnd: input.period,
    });
    return bill;
  }

  /** 生成账单入口：指定租约或全部生效（ACTIVE + EXPIRED）租约 */
  async generateBills(options?: {
    leaseId?: string;
    today?: Date;
  }): Promise<{ leaseCount: number; billIds: string[] }> {
    if (!options?.leaseId) {
      return this.generateCurrentBills(options?.today);
    }
    const { billIds } = await this.billUpTo(options.leaseId, {
      horizon: options.today,
    });
    return { leaseCount: 1, billIds };
  }

  /** 为所有生效（ACTIVE + EXPIRED 占用中）租约把出账推进到 today */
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
        async () => {
          const result = await this.billUpTo(lease.id, { horizon: today });
          return result.billIds.map((billId) => ({ id: billId }));
        },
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
        const result = await this.billUpTo(failure.targetId);
        return result.billIds.map((billId) => ({ id: billId }));
      },
    );
  }

  /** 写入租约的初始水电读数（month 为起租日所在月）；未提供的读数跳过 */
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
    const month = monthOf(lease.startDate);
    const base = {
      leaseId: lease.id,
      month,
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
      this.meterReadings(manager),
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
    if (bill.source === BillSource.HISTORY) return bill;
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
    // 补录读数按出账月归属：本期 = 出账日所在月，上期 = 前推一个付款周期
    const months = CYCLE_MONTHS[bill.lease.rentCycle];
    const currentMonth = monthOf(bill.billingDate);
    const previousMonth = monthShift(currentMonth, -months);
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
    const previousWater = await this.resolvePreviousReading(
      {
        ...readingBase,
        meterId: waterMeter.id,
        month: previousMonth,
        value: readings.previousWater,
        meterLabel: '水表',
      },
      manager,
    );
    const currentWater = await this.upsertMeterReading(
      {
        ...readingBase,
        meterId: waterMeter.id,
        month: currentMonth,
        value: readings.currentWater,
      },
      manager,
    );
    const previousPower = await this.resolvePreviousReading(
      {
        ...readingBase,
        meterId: powerMeter.id,
        month: previousMonth,
        value: readings.previousPower,
        meterLabel: '电表',
      },
      manager,
    );
    const currentPower = await this.upsertMeterReading(
      {
        ...readingBase,
        meterId: powerMeter.id,
        month: currentMonth,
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

  /** 账单抄表上下文：上期水电读数回显（数据库未记录时为 null） */
  async getUtilityReadingContext(
    billId: string,
  ): Promise<UtilityReadingContextDto> {
    const bill = await this.bills().findOne({
      where: { id: billId },
      relations: { lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    // 与补录口径一致：本期 = 出账日所在月，上期 = 前推一个付款周期
    const months = CYCLE_MONTHS[bill.lease.rentCycle];
    const currentMonth = monthOf(bill.billingDate);
    const previousMonth = monthShift(currentMonth, -months);
    const tenancy = { leaseId: bill.leaseId };
    const previousOf = async (type: MeterType) => {
      const meter = await this.metersService.findRoomMeter(
        bill.lease.roomId,
        type,
      );
      return meter
        ? findTenancyReadingAtMonth(
            this.meterReadings(),
            meter.id,
            previousMonth,
            tenancy,
          )
        : null;
    };
    const previousWater = await previousOf(MeterType.WATER);
    const previousPower = await previousOf(MeterType.POWER);
    return {
      currentMonth: monthKeyOf(currentMonth),
      previousMonth: monthKeyOf(previousMonth),
      previousWater: previousWater ? billingValue(previousWater) : null,
      previousPower: previousPower ? billingValue(previousPower) : null,
    };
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
    if (bill.source === BillSource.HISTORY) return bill;
    const { waterItem, powerItem } = findUtilityItems(bill.items);
    if (!waterItem && !powerItem) return bill;

    const readings = await this.findUtilityReadingsForBillingDate(
      bill.lease,
      bill.billingDate,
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
