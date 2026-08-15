import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, LessThanOrEqual, Not } from 'typeorm';
import { mulMoney, subMoney } from '../../../common/utils/money.util';
import { Deposit, DepositType } from '../../leases/entities/deposit.entity';
import { DepositService } from '../../leases/services/deposit.service';
import { FeeType } from '../../leases/entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { Bill, BillStatus } from '../entities/bill.entity';
import { BillCategory, BillItem } from '../entities/bill-item.entity';
import { MeterReading, MeterType } from '../entities/meter-reading.entity';
import { PaymentsService } from './payments.service';

dayjs.extend(utc);

/** 账期日对齐 UTC 零点 */
const startOfDay = (date: Date | string) => dayjs.utc(date).startOf('day');

/** 付款周期对应的月数 */
const CYCLE_MONTHS: Record<RentCycle, number> = {
  [RentCycle.MONTHLY]: 1,
  [RentCycle.QUARTERLY]: 3,
  [RentCycle.YEARLY]: 12,
};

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

type UtilityReadingsForPeriod = {
  previousWater: MeterReading | null;
  currentWater: MeterReading | null;
  previousPower: MeterReading | null;
  currentPower: MeterReading | null;
};

/** 读数齐全要求：起止均有读数且不是同一条记录 */
const hasCompleteUtilityReadings = (
  readings: UtilityReadingsForPeriod,
): boolean => {
  const { previousWater, currentWater, previousPower, currentPower } = readings;
  return (
    !!previousWater &&
    !!currentWater &&
    previousWater.id !== currentWater.id &&
    !!previousPower &&
    !!currentPower &&
    previousPower.id !== currentPower.id
  );
};

/** 账期计算与账单生成引擎（供 leases 模块复用，多表写操作可传外部事务） */
@Injectable()
export class BillingEngineService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly leaseQueries: LeaseQueryService,
    private readonly depositService: DepositService,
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

  /** 计算某出账日的预付周期（当期租金/费用）与后付周期（上期水电） */
  calculateBillingPeriods(lease: Lease, billingDate: Date) {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const billingDay = startOfDay(billingDate);
    const leaseEnd = startOfDay(lease.endDate);
    const leaseStart = startOfDay(lease.startDate);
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

  /** 租约开始日至 min(today, 结束日) 之间的全部出账日 */
  getBillingDatesThrough(lease: Lease, today: Date = new Date()): Date[] {
    const months = CYCLE_MONTHS[lease.rentCycle];
    const end = startOfDay(today).isBefore(startOfDay(lease.endDate), 'day')
      ? startOfDay(today)
      : startOfDay(lease.endDate);
    const dates: Date[] = [];
    let cursor = startOfDay(lease.startDate);
    while (cursor.isBefore(end, 'day') || cursor.isSame(end, 'day')) {
      dates.push(cursor.toDate());
      cursor = cursor.add(months, 'month');
    }
    return dates;
  }

  /** 查找指定日期或之前最近的一条读数 */
  private async findReadingAtOrBefore(
    organizationId: string,
    roomId: string,
    meterType: MeterType,
    date: Date,
    manager?: EntityManager,
  ) {
    return this.meterReadings(manager).findOne({
      where: {
        organizationId,
        roomId,
        meterType,
        readingDate: LessThanOrEqual(startOfDay(date).toDate()),
      },
      order: { readingDate: 'DESC' },
    });
  }

  /** 查询后付周期起止的水电读数 */
  private async findUtilityReadingsForPeriod(
    organizationId: string,
    roomId: string,
    periodStart: Date,
    periodEnd: Date,
    manager?: EntityManager,
  ): Promise<UtilityReadingsForPeriod> {
    const previousWater = await this.findReadingAtOrBefore(
      organizationId,
      roomId,
      MeterType.WATER,
      periodStart,
      manager,
    );
    const currentWater = await this.findReadingAtOrBefore(
      organizationId,
      roomId,
      MeterType.WATER,
      periodEnd,
      manager,
    );
    const previousPower = await this.findReadingAtOrBefore(
      organizationId,
      roomId,
      MeterType.POWER,
      periodStart,
      manager,
    );
    const currentPower = await this.findReadingAtOrBefore(
      organizationId,
      roomId,
      MeterType.POWER,
      periodEnd,
      manager,
    );
    return { previousWater, currentWater, previousPower, currentPower };
  }

  /**
   * 为指定出账日生成账单（幂等）：同租约同出账日已有未作废且含非押金条目的账单则直接返回。
   * 首期只有预付条目；后续账期附加上期水电条目，读数齐全直接算金额，否则置 PENDING 待抄表。
   */
  async generateBillForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager?: EntityManager,
  ): Promise<Bill> {
    const { bill } = await this.createBillForBillingDate(
      lease,
      billingDate,
      manager,
    );
    return bill;
  }

  private async createBillForBillingDate(
    lease: Lease,
    billingDate: Date,
    manager?: EntityManager,
  ): Promise<{ bill: Bill; created: boolean }> {
    const billingDay = startOfDay(billingDate).toDate();
    // 押金账单可能与首期账单同日出账，不能视为已生成；已作废账单允许重新生成
    const existingBills = await this.bills(manager).find({
      where: {
        leaseId: lease.id,
        billingDate: billingDay,
        status: Not(BillStatus.VOID),
      },
      relations: { items: true },
    });
    const existing = existingBills.find((b) =>
      (b.items ?? []).some((item) => item.category !== BillCategory.DEPOSIT),
    );
    if (existing) return { bill: existing, created: false };

    const periods = this.calculateBillingPeriods(lease, billingDate);
    const items: Array<Partial<BillItem>> = [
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

    // 出账日晚于起租日才产生上期水电
    const hasPostpaid = startOfDay(billingDate).isAfter(
      startOfDay(lease.startDate),
      'day',
    );
    let status = BillStatus.UNPAID;
    if (hasPostpaid) {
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
        lease.organizationId,
        lease.roomId,
        periods.postpaid.start,
        periods.postpaid.end,
        manager,
      );
      if (!hasCompleteUtilityReadings(readings)) {
        // 读数不足：仍出账但标记待抄表
        status = BillStatus.PENDING;
      } else {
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
      }
      items.push(waterItem, powerItem);
    }

    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        organizationId: lease.organizationId,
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
    return { bill: { ...bill, items: savedItems }, created: true };
  }

  /** 为租约生成账单，返回本次新生成的账单列表 */
  async generateLeaseBills(
    lease: Lease,
    options?: { today?: Date; onlyCurrentPeriod?: boolean },
    manager?: EntityManager,
  ): Promise<Bill[]> {
    if (
      lease.status === LeaseStatus.DRAFT ||
      lease.status === LeaseStatus.EXPIRED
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
      );
      if (created) generated.push(bill);
    }
    return generated;
  }

  /** 生成账单入口：指定租约或组织内全部 ACTIVE 租约 */
  async generateBills(
    orgId: string,
    options?: { leaseId?: string; today?: Date },
  ): Promise<{ leaseCount: number; billIds: string[] }> {
    if (!options?.leaseId) {
      return this.generateCurrentBills(orgId, options?.today);
    }
    const lease = await this.leaseQueries.findById(orgId, options.leaseId, {
      fees: true,
    });
    if (!lease) throw new NotFoundException('租约不存在');
    const bills = await this.generateLeaseBills(lease, {
      today: options.today,
    });
    return { leaseCount: 1, billIds: bills.map((bill) => bill.id) };
  }

  /** 为组织内所有 ACTIVE 租约生成当期账单 */
  async generateCurrentBills(
    orgId: string,
    today: Date = new Date(),
  ): Promise<{ leaseCount: number; billIds: string[] }> {
    const leases = await this.leaseQueries.findActive(orgId, { fees: true });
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
    const periodStart = startOfDay(lease.startDate).toDate();
    const periodEnd = startOfDay(lease.endDate).toDate();
    const bill = await this.bills(manager).save(
      this.bills(manager).create({
        organizationId: lease.organizationId,
        leaseId: lease.id,
        billingDate: periodStart,
        dueDate: periodStart,
        status: BillStatus.UNPAID,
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
    return this.depositService.create(
      {
        organizationId: lease.organizationId,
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
    const readingDate = startOfDay(lease.startDate).toDate();
    const base = {
      organizationId: lease.organizationId,
      roomId: lease.roomId,
      leaseId: lease.id,
      readingDate,
    };
    if (waterValue !== undefined) {
      await readings.save(
        readings.create({
          ...base,
          meterType: MeterType.WATER,
          value: waterValue,
        }),
      );
    }
    if (powerValue !== undefined) {
      await readings.save(
        readings.create({
          ...base,
          meterType: MeterType.POWER,
          value: powerValue,
        }),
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

  /** 同房间同表同日期已存在读数则更新，否则创建 */
  private async upsertMeterReading(
    data: {
      organizationId: string;
      roomId: string;
      leaseId: string;
      meterType: MeterType;
      readingDate: Date;
      value: number;
    },
    manager?: EntityManager,
  ) {
    const existing = await this.meterReadings(manager).findOne({
      where: {
        roomId: data.roomId,
        meterType: data.meterType,
        readingDate: data.readingDate,
      },
      order: { createdAt: 'DESC' },
    });
    if (existing) {
      await this.meterReadings(manager).update(existing.id, {
        value: data.value,
      });
      return;
    }
    await this.meterReadings(manager).save(
      this.meterReadings(manager).create(data),
    );
  }

  /** 为账单录入水电读数：计算水电金额、PENDING→UNPAID、upsert 抄表读数 */
  async applyUtilityReadingToBill(
    orgId: string,
    billId: string,
    readings: UtilityReadingInput,
    manager?: EntityManager,
  ): Promise<Bill> {
    const bill = await this.bills(manager).findOne({
      where: { id: billId, organizationId: orgId },
      relations: { items: true, lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    const waterItem = bill.items.find(
      (item) => item.category === BillCategory.UTILITY && item.name === '水费',
    );
    const powerItem = bill.items.find(
      (item) => item.category === BillCategory.UTILITY && item.name === '电费',
    );
    if (!waterItem || !powerItem)
      throw new BadRequestException('账单缺少水电项目');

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

    const readingBase = {
      organizationId: bill.organizationId,
      roomId: bill.lease.roomId,
      leaseId: bill.leaseId,
    };
    await this.upsertMeterReading(
      {
        ...readingBase,
        meterType: MeterType.WATER,
        readingDate: waterItem.periodStart,
        value: readings.previousWater,
      },
      manager,
    );
    await this.upsertMeterReading(
      {
        ...readingBase,
        meterType: MeterType.WATER,
        readingDate: waterItem.periodEnd,
        value: readings.currentWater,
      },
      manager,
    );
    await this.upsertMeterReading(
      {
        ...readingBase,
        meterType: MeterType.POWER,
        readingDate: powerItem.periodStart,
        value: readings.previousPower,
      },
      manager,
    );
    await this.upsertMeterReading(
      {
        ...readingBase,
        meterType: MeterType.POWER,
        readingDate: powerItem.periodEnd,
        value: readings.currentPower,
      },
      manager,
    );

    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return bill;
  }

  /** 按已有抄表读数重算账单水电条目；读数不足或倒退时保持原状 */
  async retryBillBilling(
    orgId: string,
    billId: string,
    manager?: EntityManager,
  ): Promise<Bill> {
    const bill = await this.bills(manager).findOne({
      where: { id: billId, organizationId: orgId },
      relations: { items: true, lease: true },
    });
    if (!bill) throw new NotFoundException('账单不存在');
    const waterItem = bill.items.find(
      (item) => item.category === BillCategory.UTILITY && item.name === '水费',
    );
    const powerItem = bill.items.find(
      (item) => item.category === BillCategory.UTILITY && item.name === '电费',
    );
    if (!waterItem || !powerItem) return bill;

    const readings = await this.findUtilityReadingsForPeriod(
      bill.organizationId,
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
