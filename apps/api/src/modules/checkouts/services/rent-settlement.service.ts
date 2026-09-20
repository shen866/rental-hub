import { BadRequestException, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { monthOf } from '../../../common/utils/date.util';
import {
  findTenancyReadingAtMonth,
  findTenancyReadingBeforeMonth,
} from '../../../common/utils/meter-readings';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { BillingEngineService } from '../../bills';
import { billingValue, utilityAmount } from '../../bills';
import { saveMeterReading } from '../../bills';
import {
  calculateSettledRent,
  rentDay,
  rentalMonthIndex,
  rentMonthStart,
} from '../../bills';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { CYCLE_MONTHS, Lease } from '../../leases/entities/lease.entity';

dayjs.extend(utc);

/** 校验日租独立定价与转换区间；显式起点避免隐式重算历史月份。 */
function validateRentSettlement(
  lease: Lease,
  dto: TerminateLeaseDto,
  terminateDate: Date,
) {
  if (rentDay(terminateDate).isBefore(rentDay(lease.startDate))) {
    throw new BadRequestException('退租日不能早于起租日');
  }
  if (
    (dto.rentSettlementMode ?? RentSettlementMode.MONTHLY) ===
    RentSettlementMode.MONTHLY
  ) {
    if (dto.dailyRent != null || dto.dailyRentStartDate != null) {
      throw new BadRequestException('按月结算不能填写日租金或转换日期');
    }
    return;
  }
  if (!Number.isFinite(dto.dailyRent) || dto.dailyRent! <= 0) {
    throw new BadRequestException('转日租必须填写独立日租金');
  }
  // 转日租起始日缺省时按租约推导：最后一个完整租赁月的起始日，超出整月的天数按日租计费
  if (!dto.dailyRentStartDate) {
    dto.dailyRentStartDate = rentMonthStart(
      lease.startDate,
      rentalMonthIndex(lease.startDate, terminateDate),
    ).format('YYYY-MM-DD');
  }
  const start = rentDay(dto.dailyRentStartDate);
  const index = rentalMonthIndex(lease.startDate, dto.dailyRentStartDate);
  if (
    !start.isValid() ||
    index < 0 ||
    start.isAfter(rentDay(terminateDate)) ||
    !start.isSame(rentMonthStart(lease.startDate, index))
  ) {
    throw new BadRequestException(
      '转日租起始日须为起租日或后续租赁月起始日，且不能晚于退租日',
    );
  }
}

/** 退租结算账单的租金与水电条目：原周期账单保持不变，差额与尾期水电在此轧差。 */
export type SettlementItemsResult = {
  rentItems: Array<Partial<BillItem>>;
  utilityItems: Array<Partial<BillItem>>;
  /** 租金调整净额（正=补收、负=多退） */
  rentAdjustmentAmount: number;
  utilityAmount: number;
  rentSettlementMode: RentSettlementMode;
  dailyRent: number | null;
  dailyRentStartDate: Date | null;
  dailyRentDays: number;
};

@Injectable()
export class RentSettlementService {
  constructor(
    private readonly billingEngine: BillingEngineService,
    private readonly metersService: MetersService,
  ) {}

  /**
   * 补齐漏出账后逐期折算租金，并实算尾期水电，产出结算账单条目。
   * 原周期账单完全不动（退租后按原额走正常收款），多退少补全部体现为结算账单条目。
   */
  async buildSettlementItems(
    lease: Lease,
    dto: Pick<
      TerminateLeaseDto,
      | 'rentSettlementMode'
      | 'dailyRent'
      | 'dailyRentStartDate'
      | 'finalWaterReading'
      | 'finalPowerReading'
    >,
    terminateDate: Date,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<SettlementItemsResult> {
    validateRentSettlement(lease, dto, terminateDate);
    // 退租结算需要完整账单序列折算租金：缺读数的账单照常出账（置 PENDING），
    // 尾期水电由退租终读实算兜底，不受「未完成抄表无法出账」限制
    await this.billingEngine.billUpTo(lease.id, {
      horizon: terminateDate,
      manager,
      ignoreReadings: true,
    });
    const bills = await manager.getRepository(Bill).find({
      where: {
        leaseId: lease.id,
        status: Not(In([BillStatus.VOID, BillStatus.WRITTEN_OFF])),
      },
      relations: { items: true },
      order: { billingDate: 'ASC' },
    });

    const rentItems: Array<Partial<BillItem>> = [];
    let rentAdjustmentAmount = 0;
    for (const bill of bills) {
      for (const item of bill.items.filter(
        (entry) =>
          entry.category === BillCategory.RENT && !entry.adjustmentCheckoutId,
      )) {
        const target = calculateSettledRent({
          leaseStart: lease.startDate,
          periodStart: item.periodStart,
          cycleMonths: CYCLE_MONTHS[lease.rentCycle],
          periodAmount: item.amount,
          terminateDate,
          dailyStart:
            dto.rentSettlementMode === RentSettlementMode.DAILY
              ? dto.dailyRentStartDate
              : undefined,
          dailyRent: dto.dailyRent,
        });
        const delta = subMoney(target, item.amount);
        if (delta === 0) continue;
        rentAdjustmentAmount = addMoney(rentAdjustmentAmount, delta);
        rentItems.push({
          category: BillCategory.RENT,
          name:
            dto.rentSettlementMode === RentSettlementMode.DAILY
              ? '转日租租金调整'
              : '按完整月结算调整',
          amount: delta,
          periodStart: item.periodStart,
          periodEnd: terminateDate,
          adjustmentCheckoutId: checkoutId,
          adjustsItemId: item.id,
          note:
            dto.rentSettlementMode === RentSettlementMode.DAILY
              ? `转换起日 ${dto.dailyRentStartDate}，独立日租 ${dto.dailyRent} 元，退租日计费；本期应收 ${target} 元`
              : `已入住月份按完整月收租；本期应收 ${target} 元`,
        });
      }
    }

    const periodStart = await this.resolveTailPeriodStart(lease, manager);
    if (dayjs(terminateDate).isBefore(periodStart, 'day')) {
      throw new BadRequestException('退租日早于最近出账日');
    }
    const utilityItems: Array<Partial<BillItem>> = [];
    if (dto.finalWaterReading !== undefined) {
      const amount = await this.utilityCharge(
        lease,
        MeterType.WATER,
        periodStart,
        dto.finalWaterReading,
        terminateDate,
        manager,
      );
      utilityItems.push({
        category: BillCategory.UTILITY,
        name: '水费（尾期实算）',
        amount,
        periodStart,
        periodEnd: terminateDate,
      });
    }
    if (dto.finalPowerReading !== undefined) {
      const amount = await this.utilityCharge(
        lease,
        MeterType.POWER,
        periodStart,
        dto.finalPowerReading,
        terminateDate,
        manager,
      );
      utilityItems.push({
        category: BillCategory.UTILITY,
        name: '电费（尾期实算）',
        amount,
        periodStart,
        periodEnd: terminateDate,
      });
    }

    const daily = dto.rentSettlementMode === RentSettlementMode.DAILY;
    return {
      rentItems,
      utilityItems,
      rentAdjustmentAmount,
      utilityAmount: addMoney(...utilityItems.map((item) => item.amount ?? 0)),
      rentSettlementMode: dto.rentSettlementMode ?? RentSettlementMode.MONTHLY,
      dailyRent: daily ? dto.dailyRent! : null,
      dailyRentStartDate: daily
        ? rentDay(dto.dailyRentStartDate!).toDate()
        : null,
      dailyRentDays: daily
        ? rentDay(terminateDate).diff(rentDay(dto.dailyRentStartDate!), 'day') +
          1
        : 0,
    };
  }

  /** 确定尾期水电的起算：最近出账日（无账单时为起租日）。 */
  private async resolveTailPeriodStart(
    lease: Lease,
    manager: EntityManager,
  ): Promise<Date> {
    const lastBill = await manager.getRepository(Bill).findOne({
      where: { leaseId: lease.id, status: Not(BillStatus.VOID) },
      order: { billingDate: 'DESC' },
    });
    const leaseStart = dayjs.utc(lease.startDate).startOf('day');
    const candidates = [leaseStart.toDate()];
    if (lastBill) candidates.push(dayjs.utc(lastBill.billingDate).toDate());
    return new Date(Math.max(...candidates.map((date) => date.getTime())));
  }

  /**
   * 使用退租日终表读数按月份结算尾期水电：
   * 终读月晚于最后出账月时，终读作为终读月的月度读数入账，尾期 = 终读月 − 最后出账月读数；
   * 同月退租时当月用量已随周期账单出账，尾期只轧差「终读 − 当月已出账读数」，
   * 当月尚无读数（账单缺读数）时终读直接入账、上期取上一月读数，差额计入尾期。
   */
  private async utilityCharge(
    lease: Lease,
    type: MeterType,
    tailStart: Date,
    finalValue: number,
    terminateDate: Date,
    manager: EntityManager,
  ): Promise<number> {
    const meter = await this.metersService.findOrCreateRoomMeter(
      lease.roomId,
      type,
      manager,
    );
    const repo = manager.getRepository(MeterReading);
    const tenancy = { leaseId: lease.id };
    const finalMonth = monthOf(terminateDate);
    const lastBilledMonth = monthOf(tailStart);
    const unitPrice =
      type === MeterType.WATER ? lease.waterUnitPrice : lease.powerUnitPrice;

    if (finalMonth <= lastBilledMonth) {
      const monthReading = await findTenancyReadingAtMonth(
        repo,
        meter.id,
        finalMonth,
        tenancy,
      );
      if (monthReading)
        return utilityAmount(
          billingValue(monthReading),
          addMoney(finalValue, monthReading.usageOffset ?? 0),
          unitPrice,
        );
      await saveMeterReading(manager, {
        meterId: meter.id,
        leaseId: lease.id,
        month: finalMonth,
        value: finalValue,
      });
      const previous = await findTenancyReadingBeforeMonth(
        repo,
        meter.id,
        finalMonth,
        tenancy,
      );
      return utilityAmount(
        previous ? billingValue(previous) : meter.initialValue,
        finalValue,
        unitPrice,
      );
    }

    const current = await saveMeterReading(manager, {
      meterId: meter.id,
      leaseId: lease.id,
      month: finalMonth,
      value: finalValue,
    });
    const previous =
      (await findTenancyReadingAtMonth(
        repo,
        meter.id,
        lastBilledMonth,
        tenancy,
      )) ??
      (await findTenancyReadingBeforeMonth(
        repo,
        meter.id,
        finalMonth,
        tenancy,
      ));
    return utilityAmount(
      previous ? billingValue(previous) : meter.initialValue,
      billingValue(current),
      unitPrice,
    );
  }
}
