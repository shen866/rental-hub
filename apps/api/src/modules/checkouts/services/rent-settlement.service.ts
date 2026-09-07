import { BadRequestException, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EntityManager, In, LessThanOrEqual, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MetersService } from '../../apartments/meters.service';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { BillingEngineService } from '../../bills';
import { billingValue, utilityAmount } from '../../bills/utils/meter-usage';
import { saveMeterReading } from '../../bills/utils/save-meter-reading';
import {
  calculateSettledRent,
  rentDay,
  rentalMonthIndex,
  rentMonthStart,
} from '../../bills/utils/rent-calculator';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../../leases/entities/lease.entity';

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
  if (
    !Number.isFinite(dto.dailyRent) ||
    dto.dailyRent! <= 0 ||
    !dto.dailyRentStartDate
  ) {
    throw new BadRequestException('转日租必须填写独立日租金和转换起始日');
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
    dto: TerminateLeaseDto,
    terminateDate: Date,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<SettlementItemsResult> {
    validateRentSettlement(lease, dto, terminateDate);
    await this.billingEngine.generateLeaseBills(
      { ...lease, status: LeaseStatus.EXPIRED },
      { today: terminateDate },
      manager,
    );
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

    const periodStart = await this.resolveTailPeriodStart(
      lease,
      terminateDate,
      manager,
    );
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

  /** 确定尾期水电的起算日：最近出账日，无账单时为起租日。 */
  private async resolveTailPeriodStart(
    lease: Lease,
    terminateDate: Date,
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

  /** 使用退租日终表读数与累计衔接量结算尾期水电。 */
  private async utilityCharge(
    lease: Lease,
    type: MeterType,
    periodStart: Date,
    finalValue: number,
    terminateDate: Date,
    manager: EntityManager,
  ): Promise<number> {
    const meter = await this.metersService.findOrCreateRoomMeter(
      lease.roomId,
      type,
      manager,
    );
    const previous = await manager.getRepository(MeterReading).findOne({
      where: { meterId: meter.id, readingDate: LessThanOrEqual(periodStart) },
      order: { readingDate: 'DESC' },
    });
    const current = await saveMeterReading(manager, {
      meterId: meter.id,
      leaseId: lease.id,
      readingDate: dayjs.utc(terminateDate).startOf('day').toDate(),
      value: finalValue,
    });
    const previousValue = previous
      ? billingValue(previous)
      : meter.initialValue;
    const unitPrice =
      type === MeterType.WATER ? lease.waterUnitPrice : lease.powerUnitPrice;
    return utilityAmount(previousValue, billingValue(current), unitPrice);
  }
}
