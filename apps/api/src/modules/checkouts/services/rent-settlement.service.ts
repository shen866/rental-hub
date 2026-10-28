import { BadRequestException, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EntityManager, In, Not } from 'typeorm';
import { addMoney, subMoney } from '../../../common/utils/money.util';
import { MeterType } from '../../apartments/entities/meter.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import {
  BillingEngineService,
  MeterReadingsService,
  calculateSettledRent,
  rentDay,
} from '../../bills';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { CYCLE_MONTHS, Lease } from '../../leases/entities/lease.entity';
import { validateRentSettlement } from './rent-settlement-rules';
import type { SettlementItemsResult } from './checkout-settlement.types';

dayjs.extend(utc);

@Injectable()
export class RentSettlementService {
  constructor(
    private readonly billingEngine: BillingEngineService,
    private readonly meterReadings: MeterReadingsService,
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
      forTermination: true,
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
      const amount = await this.meterReadings.recordFinalReading({
        lease,
        type: MeterType.WATER,
        tailStart: periodStart,
        finalValue: dto.finalWaterReading,
        terminateDate,
        manager,
      });
      utilityItems.push({
        category: BillCategory.UTILITY,
        name: '水费（尾期实算）',
        amount,
        periodStart,
        periodEnd: terminateDate,
      });
    }
    if (dto.finalPowerReading !== undefined) {
      const amount = await this.meterReadings.recordFinalReading({
        lease,
        type: MeterType.POWER,
        tailStart: periodStart,
        finalValue: dto.finalPowerReading,
        terminateDate,
        manager,
      });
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
}
