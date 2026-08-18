import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager, LessThanOrEqual, Not } from 'typeorm';
import { addMoney, mulMoney } from '../../../common/utils/money.util';
import {
  Checkout,
  CheckoutStatus,
} from '../../checkouts/entities/checkout.entity';
import {
  Settlement,
  SettlementStatus,
} from '../../checkouts/entities/settlement.entity';
import { MeterType } from '../../apartments/entities/meter.entity';
import { MeterReading } from '../../bills/entities/meter-reading.entity';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { PaymentsService } from '../../bills/services/payments.service';
import { MetersService } from '../../apartments/meters.service';
import { Lease, LeaseStatus, RentCycle } from '../entities/lease.entity';
import { LeaseFee, FeeType } from '../entities/lease-fee.entity';
import { TerminateLeaseDto } from '../dto/terminate-lease.dto';
import { SettleDepositService } from './settle-deposit.service';

dayjs.extend(utc);

const CYCLE_MONTHS: Record<RentCycle, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};

type TailBillInput = {
  lease: Lease & { fees?: LeaseFee[] };
  periodStart: Date;
  terminateDate: Date;
  damageDeduction: number;
  finalWaterReading?: number;
  finalPowerReading?: number;
};

@Injectable()
export class TerminateLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentsService: PaymentsService,
    private readonly metersService: MetersService,
    private readonly settleDepositService: SettleDepositService,
  ) {}

  async execute(
    leaseId: string,
    dto: TerminateLeaseDto,
    operatorId: string,
  ) {
    const lease = await this.dataSource.getRepository(Lease).findOne({
      where: { id: leaseId },
      relations: { fees: true, room: true },
    });
    if (!lease) throw new NotFoundException('租约不存在');
    if (
      lease.status !== LeaseStatus.ACTIVE &&
      lease.status !== LeaseStatus.EXPIRED
    ) {
      throw new BadRequestException('仅生效租约可以退租');
    }

    const terminateDate = dto.terminateDate
      ? dayjs.utc(dto.terminateDate).startOf('day').toDate()
      : dayjs.utc().startOf('day').toDate();

    return this.dataSource.transaction(async (manager) => {
      const checkout = await manager.getRepository(Checkout).save(
        manager.getRepository(Checkout).create({
          leaseId,
          status: CheckoutStatus.PENDING,
          inspectionNote: dto.inspectionNote ?? null,
          damageDeduction: dto.damageDeduction ?? 0,
        }),
      );
      await manager.getRepository(Checkout).update(checkout.id, {
        status: CheckoutStatus.INSPECTED,
      });

      const periodStart = await this.resolveTailPeriodStart(
        lease,
        terminateDate,
        manager,
      );
      if (dayjs(terminateDate).isBefore(periodStart, 'day')) {
        throw new BadRequestException('退租日早于最近出账日');
      }
      const tailBill = await this.createTailBill(
        {
          lease,
          periodStart,
          terminateDate,
          damageDeduction: dto.damageDeduction ?? 0,
          finalWaterReading: dto.finalWaterReading,
          finalPowerReading: dto.finalPowerReading,
        },
        manager,
      );

      const settleResult = await this.settleDepositService.settle(
        leaseId,
        { operatorId, refundMethod: dto.refundMethod },
        manager,
      );

      const utilityAmount = addMoney(
        ...(tailBill.items ?? [])
          .filter((item) => item.category === BillCategory.UTILITY)
          .map((item) => item.amount),
      );
      const settlement = await manager.getRepository(Settlement).save(
        manager.getRepository(Settlement).create({
          checkoutId: checkout.id,
          leaseId,
          unpaidAmount: settleResult.unpaidBeforeAmount,
          utilityAmount,
          damageAmount: dto.damageDeduction ?? 0,
          depositAppliedAmount: settleResult.deductedAmount,
          depositReturnedAmount: settleResult.refundedAmount,
          outstandingAmount: settleResult.outstandingAmount,
          status: SettlementStatus.SETTLED,
        }),
      );

      await manager.getRepository(Checkout).update(checkout.id, {
        status: CheckoutStatus.SETTLED,
      });
      await manager.getRepository(Room).update(lease.roomId, {
        status: RoomStatus.VACANT,
      });
      await manager.getRepository(Lease).update(lease.id, {
        status: LeaseStatus.TERMINATED,
        terminatedAt: new Date(),
      });

      return {
        leaseId,
        checkoutId: checkout.id,
        settlementId: settlement.id,
        tailBillId: tailBill.id,
        ...settleResult,
        settlementBillIds: settleResult.settlementBillIds,
      };
    });
  }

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
    const latest = new Date(
      Math.max(...candidates.map((date) => date.getTime())),
    );
    return latest;
  }

  private async createTailBill(
    input: TailBillInput,
    manager: EntityManager,
  ): Promise<
    Bill & { items?: Array<{ category: BillCategory; amount: number }> }
  > {
    const { lease, periodStart, terminateDate } = input;
    const periodStartDay = dayjs.utc(periodStart).startOf('day');
    const terminateDay = dayjs.utc(terminateDate).startOf('day');
    const cycleMonths = CYCLE_MONTHS[lease.rentCycle];
    const cycleEnd = periodStartDay.add(cycleMonths, 'month');
    const cycleDays = cycleEnd.diff(periodStartDay, 'day');
    const occupiedDays = terminateDay.diff(periodStartDay, 'day') + 1;
    const ratio = cycleDays > 0 ? occupiedDays / cycleDays : 0;

    const items: Array<{
      category: BillCategory;
      name: string;
      amount: number;
      periodStart: Date;
      periodEnd: Date;
    }> = [
      {
        category: BillCategory.RENT,
        name: '房租（尾期按天折算）',
        amount: mulMoney(lease.rentAmount, ratio),
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      },
    ];
    for (const fee of lease.fees ?? []) {
      items.push({
        category:
          fee.type === FeeType.OTHER ? BillCategory.OTHER : BillCategory.FEE,
        name: fee.name,
        amount: mulMoney(fee.amount, ratio),
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }

    if (input.finalWaterReading !== undefined) {
      const amount = await this.utilityAmount(
        lease,
        MeterType.WATER,
        periodStart,
        input.finalWaterReading,
        manager,
      );
      items.push({
        category: BillCategory.UTILITY,
        name: '水费（尾期实算）',
        amount,
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }
    if (input.finalPowerReading !== undefined) {
      const amount = await this.utilityAmount(
        lease,
        MeterType.POWER,
        periodStart,
        input.finalPowerReading,
        manager,
      );
      items.push({
        category: BillCategory.UTILITY,
        name: '电费（尾期实算）',
        amount,
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }

    if (input.damageDeduction > 0) {
      items.push({
        category: BillCategory.OTHER,
        name: '损坏扣款',
        amount: input.damageDeduction,
        periodStart: periodStartDay.toDate(),
        periodEnd: terminateDay.toDate(),
      });
    }

    const bill = await manager.getRepository(Bill).save(
      manager.getRepository(Bill).create({
        leaseId: lease.id,
        billingDate: periodStartDay.toDate(),
        dueDate: terminateDay.toDate(),
        status: BillStatus.UNPAID,
      }),
    );
    const savedItems = await manager.getRepository(BillItem).save(
      items.map((item) =>
        manager.getRepository(BillItem).create({
          ...item,
          billId: bill.id,
        }),
      ),
    );
    await this.paymentsService.refreshBillTotals(bill.id, manager);
    return { ...bill, items: savedItems };
  }

  private async utilityAmount(
    lease: Lease,
    type: MeterType,
    periodStart: Date,
    finalValue: number,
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
    await manager.getRepository(MeterReading).save(
      manager.getRepository(MeterReading).create({
        meterId: meter.id,
        leaseId: lease.id,
        readingDate: dayjs.utc().startOf('day').toDate(),
        value: finalValue,
      }),
    );
    const previousValue = previous?.value ?? 0;
    const usage =
      Math.max(0, finalValue - previousValue) * Number(meter.multiplier ?? 1);
    const unitPrice =
      type === MeterType.WATER ? lease.waterUnitPrice : lease.powerUnitPrice;
    return mulMoney(usage, unitPrice);
  }
}
