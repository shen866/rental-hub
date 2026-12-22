import { leaseDepositOn } from '../../leases/entities/lease.entity';
import {
  billingMonthsOn,
  checkoutRentPeriod,
} from '../../leases/entities/rental-month';
import { rentBillAmount } from './rent-bill-amount';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, In, Not, LessThanOrEqual } from 'typeorm';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import {
  addMoney,
  roundMoney,
  subMoney,
  depositAvailable,
} from '../../../common/utils/money.util';
import { MeterType } from '../../apartments/entities/meter.entity';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import {
  BillCategory,
  ReceivableDraft,
} from '../../bills/entities/receivable.types';
import {
  MeterReadingsService,
  unusedAdvance,
  calculateSettledRent,
  utilityAmount,
} from '../../bills';
import { RentSettlementMode } from '../../../shared/rent-settlement-mode';
import { startOfDay } from '../../../common/utils/date.util';
import { SettleCheckoutDto } from '../dto/settle-checkout.dto';
import { Lease } from '../../leases/entities/lease.entity';
import { validateRentSettlement } from './rent-settlement-rules';
import type { SettlementItemsResult } from './checkout-settlement.types';

dayjs.extend(utc);

@Injectable()
export class RentSettlementService {
  constructor(
    private readonly meterReadings: MeterReadingsService,
    private readonly dataSource: DataSource,
  ) {}

  /** 查询原租约两块表的尾期计费依据；试算不补账也不登记抄表。 */
  async transferUtilityContext(leaseId: string, date: string) {
    const manager = this.dataSource.manager;
    const lease = await manager.getRepository(Lease).findOneBy({ id: leaseId });
    if (!lease) throw new NotFoundException('租约不存在');
    const terminateDate = startOfDay(date).toDate();
    return this.utilityContext(lease, terminateDate, manager);
  }

  /** 换房只结清原房，房租押金结转到新房，钥匙押金按本次实际退还额冲减。 */
  async previewTransfer(
    lease: Lease,
    terminateDate: Date,
    manager: EntityManager,
    dto: SettleCheckoutDto & {
      roomDepositAmount?: number;
      depositOffsetAmount?: number;
      finalWaterReading: number;
      finalPowerReading: number;
    },
  ) {
    const leaseId = lease.id;
    const { water, power } = await this.utilityContext(
      lease,
      terminateDate,
      manager,
    );
    const { rentAdjustmentAmount } = await this.rentAdjustments(
      lease,
      {
        moveOutOn: startOfDay(terminateDate).add(1, 'day').format('YYYY-MM-DD'),
      },
      terminateDate,
      manager,
    );
    const roomDeposit = await manager
      .getRepository(Deposit)
      .findOneBy({ leaseId, type: DepositType.ROOM });
    const available = roomDeposit ? depositAvailable(roomDeposit) : 0;
    const desired =
      dto.roomDepositAmount ??
      leaseDepositOn(lease, startOfDay(terminateDate).add(1, 'day').toDate());
    const depositOffsetAmount = dto.depositOffsetAmount ?? 0;
    const roomDepositDifference = subMoney(desired, available);
    const waterAmount = utilityAmount(
      water.billingStartValue,
      dto.finalWaterReading,
      water.unitPrice,
    );
    const powerAmount = utilityAmount(
      power.billingStartValue,
      dto.finalPowerReading,
      power.unitPrice,
    );
    const netAmount = addMoney(
      roomDepositDifference,
      depositOffsetAmount,
      rentAdjustmentAmount,
      waterAmount,
      powerAmount,
      dto.damageDeduction ?? 0,
      ...(dto.extraFees ?? []).map((fee) => fee.amount),
      -(dto.keyRefundAmount ?? 0),
    );
    return {
      rentAdjustmentAmount,
      roomDepositDifference,
      waterAmount,
      powerAmount,
      carriedDepositAmount: Math.min(available, desired),
      depositOffsetAmount,
      netAmount,
    };
  }

  /** 按结算日取同一租约的尾期水电依据。 */
  async utilityContext(
    lease: Lease,
    terminateDate: Date,
    manager: EntityManager,
  ) {
    const tailStart = await this.resolveTailPeriodStart(
      lease,
      terminateDate,
      manager,
    );
    const [water, power] = await Promise.all(
      [MeterType.WATER, MeterType.POWER].map((type) =>
        this.meterReadings.finalMeterContext(
          lease,
          type,
          tailStart,
          terminateDate,
          manager,
        ),
      ),
    );
    return { water, power };
  }

  /**
   * 按已补齐的账单逐期折算租金，并实算尾期水电，产出结算账单条目。
   * 租金按原周期账单折算，多退少补体现为结算账单条目。
   */
  async buildSettlementItems(
    lease: Lease,
    dto: Pick<
      SettleCheckoutDto,
      | 'rentSettlementMode'
      | 'dailyRent'
      | 'finalWaterReading'
      | 'finalPowerReading'
      | 'waterTransition'
      | 'powerTransition'
      | 'meterNote'
    > & { moveOutOn?: string },
    terminateDate: Date,
    checkoutId: string,
    manager: EntityManager,
  ): Promise<SettlementItemsResult> {
    validateRentSettlement(lease, dto, terminateDate);
    const dailyPeriod =
      dto.rentSettlementMode === RentSettlementMode.DAILY
        ? checkoutRentPeriod(lease, terminateDate)
        : undefined;
    const { rentItems, rentAdjustmentAmount } = await this.rentAdjustments(
      lease,
      dto,
      terminateDate,
      manager,
      checkoutId,
      dailyPeriod,
    );

    const periodStart = await this.resolveTailPeriodStart(
      lease,
      terminateDate,
      manager,
    );
    if (dayjs(terminateDate).isBefore(periodStart, 'day')) {
      throw new BadRequestException('退租日早于最近出账日');
    }
    const utilityItems: Array<Partial<ReceivableDraft>> = [];
    if (dto.finalWaterReading != null) {
      const amount = await this.meterReadings.recordFinalReading({
        lease,
        type: MeterType.WATER,
        tailStart: periodStart,
        finalValue: dto.finalWaterReading,
        transition: dto.waterTransition,
        note: dto.meterNote,
        terminateDate,
        manager,
      });
      utilityItems.push({
        category: BillCategory.UTILITY,
        meterType: MeterType.WATER,
        name: '水费（尾期实算）',
        amount,
        periodStart,
        periodEnd: terminateDate,
      });
    }
    if (dto.finalPowerReading != null) {
      const amount = await this.meterReadings.recordFinalReading({
        lease,
        type: MeterType.POWER,
        tailStart: periodStart,
        finalValue: dto.finalPowerReading,
        transition: dto.powerTransition,
        note: dto.meterNote,
        terminateDate,
        manager,
      });
      utilityItems.push({
        category: BillCategory.UTILITY,
        meterType: MeterType.POWER,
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
      dailyRentStartDate: dailyPeriod
        ? startOfDay(dailyPeriod.startDate).toDate()
        : null,
      dailyRentDays: dailyPeriod?.occupiedDays ?? 0,
    };
  }

  /** 按相同的原账单及调整单折算租金，预览与入账共用。 */
  private async rentAdjustments(
    lease: Lease,
    dto: Pick<SettleCheckoutDto, 'rentSettlementMode' | 'dailyRent'> & {
      moveOutOn?: string;
    },
    terminateDate: Date,
    manager: EntityManager,
    checkoutId?: string,
    dailyPeriod?: ReturnType<typeof checkoutRentPeriod>,
  ) {
    const bills = await manager.getRepository(Bill).find({
      where: {
        leaseId: lease.id,
        status: Not(In([BillStatus.VOID, BillStatus.WRITTEN_OFF])),
      },

      order: { billingCycleStart: 'ASC' },
    });

    const rentItems: Array<Partial<ReceivableDraft>> = [];
    let rentAdjustmentAmount = 0;
    for (const bill of bills) {
      for (const item of [bill].filter(
        (entry) =>
          entry.category === BillCategory.RENT &&
          !unusedAdvance(entry, terminateDate) &&
          !entry.adjustmentCheckoutId &&
          !entry.adjustmentType,
      )) {
        const periodAmount = rentBillAmount(item, bills);
        const days =
          startOfDay(item.periodEnd).diff(startOfDay(item.periodStart), 'day') +
          1;
        const occupied =
          startOfDay(terminateDate).diff(startOfDay(item.periodStart), 'day') +
          1;
        const target = dto.moveOutOn
          ? roundMoney(
              (periodAmount * Math.max(0, Math.min(days, occupied))) / days,
            )
          : calculateSettledRent({
              leaseStart: lease.billingAnchorDate ?? lease.startDate,
              periodStart: item.periodStart,
              cycleMonths: billingMonthsOn(lease, item.periodStart),
              periodAmount,
              terminateDate,
              dailyStart: dailyPeriod?.startDate,
              dailyRent: dto.dailyRent,
            });
        const delta = subMoney(target, periodAmount);
        if (delta === 0) continue;
        rentAdjustmentAmount = addMoney(rentAdjustmentAmount, delta);
        rentItems.push({
          category: BillCategory.RENT,
          name:
            dto.rentSettlementMode === RentSettlementMode.DAILY
              ? '转日租租金调整'
              : dto.moveOutOn
                ? '换房按实际天数结算'
                : '按完整月结算调整',
          amount: delta,
          periodStart: item.periodStart,
          periodEnd: terminateDate,
          adjustmentCheckoutId: checkoutId,
          adjustsBillId: item.id,
          note:
            dto.rentSettlementMode === RentSettlementMode.DAILY
              ? `本周期已住 ${dailyPeriod?.occupiedDays} 天，日租 ${dto.dailyRent} 元，退租日计费；本期应收 ${target} 元`
              : dto.moveOutOn
                ? `换房按实际入住天数折算，本期应收 ${target} 元`
                : `已入住月份按完整月收租；本期应收 ${target} 元`,
        });
      }
    }

    return { rentItems, rentAdjustmentAmount };
  }

  /** 确定尾期水电的起算：最近出账日（无账单时为起租日）。 */
  private async resolveTailPeriodStart(
    lease: Lease,
    terminateDate: Date,
    manager: EntityManager,
  ): Promise<Date> {
    const lastBill = await manager.getRepository(Bill).findOne({
      where: {
        leaseId: lease.id,
        status: Not(BillStatus.VOID),
        source: In([BillSource.INITIAL, BillSource.PERIODIC]),
        category: BillCategory.RENT,
        billingCycleStart: LessThanOrEqual(terminateDate),
      },
      order: { billingCycleStart: 'DESC' },
    });
    const leaseStart = dayjs.utc(lease.startDate).startOf('day');
    const candidates = [leaseStart.toDate()];
    if (lastBill)
      candidates.push(dayjs.utc(lastBill.billingCycleStart).toDate());
    return new Date(Math.max(...candidates.map((date) => date.getTime())));
  }
}
