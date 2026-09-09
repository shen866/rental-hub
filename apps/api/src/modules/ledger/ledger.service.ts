import { Injectable, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, Not, In } from 'typeorm';
import {
  addMoney,
  mulMoney,
  roundMoney,
  subMoney,
} from '../../common/utils/money.util';
import { Apartment } from '../apartments/entities/apartment.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../apartments/entities/meter.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { findReadingAtOrBefore } from '../bills/services/meter-reading-lookup';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { Expense, ExpenseStatus } from '../expenses/entities/expense.entity';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../master-leases/entities/master-lease.entity';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
} from '../leases/entities/lease.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import { LandlordDeposit } from '../master-leases/entities/landlord-deposit.entity';

dayjs.extend(utc);

/** 账期边界（YYYY-MM → [起, 止)） */
type PeriodRange = { start: Date; end: Date };

/**
 * 经营概览（ledger，只读聚合，§7）：
 * 每公寓 × 每账期给出 应收/应付/毛利/水电差价/空置成本/覆盖度/押金净头寸。
 * 口径严格对应业务设计 §5：应收不含押金账单、水电差价收益口径（Σ分表 − 总表）、
 * 空置成本 = 整租租金 × 空置房间数 / 可租房间数（分解指标，不并入应付）。
 */
@Injectable()
export class LedgerService {
  constructor(private readonly dataSource: DataSource) {}

  /** 单公寓账期对账（编排：公寓/租约/应收/应付/水电/押金各指标见下方辅助方法） */
  async apartmentPeriod(apartmentId: string, period: string) {
    const apartment = await this.dataSource.getRepository(Apartment).findOne({
      where: { id: apartmentId },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');

    const { start, end } = this.resolvePeriod(period);
    const rooms = await this.dataSource.getRepository(Room).find({
      where: { apartmentId },
      withDeleted: false,
    });
    const rentableRooms = rooms.filter(
      (room) => room.status !== RoomStatus.SELF_USE,
    ).length;
    const vacantRooms = rooms.filter(
      (room) =>
        room.status === RoomStatus.VACANT ||
        room.status === RoomStatus.MAINTENANCE,
    ).length;

    const effectiveLeases = await this.findEffectiveLeases(apartmentId);
    const masterLease = await this.findEffectiveMasterLease(apartmentId);

    // 应收 = Σ账单（source ∈ {PERIODIC, SETTLEMENT}，剔除 VOID/WRITTEN_OFF，账期 = billingDate 落在 [start, end)）
    const receivable = await this.sumReceivable(apartmentId, start, end);
    // 应付 = Σ应付（剔除 VOID，账期 = billingDate 落在 [start, end)）
    const payable = await this.sumPayable(apartmentId, start, end);
    // 水电差价（收益口径：Σ分表费用 − 总表费用）
    const utilityDiffAmount = await this.utilityDiff(
      apartmentId,
      start,
      end,
      masterLease,
    );

    // 空置成本（分解指标）：整租租金 × 空置房间数 / 可租房间数
    const vacancyCost =
      rentableRooms > 0 && masterLease
        ? mulMoney(masterLease.rentAmount, vacantRooms / rentableRooms)
        : 0;
    // 租金覆盖度：Σ已生效租约租金 / 整租租金
    const totalRent = addMoney(
      ...effectiveLeases.map((lease) => lease.rentAmount),
    );
    const coverage =
      masterLease && masterLease.rentAmount > 0
        ? roundMoney(totalRent / masterLease.rentAmount)
        : null;

    // 押金净头寸：收租客押金（负债）− 付房东押金（资产）
    const { tenantDepositNet, landlordDepositNet } =
      await this.calcDepositNets(apartmentId);

    return {
      apartmentId,
      period,
      receivable,
      payable,
      grossProfit: subMoney(receivable, payable),
      utilityDiff: utilityDiffAmount,
      vacancyCost,
      occupancy:
        rentableRooms > 0
          ? roundMoney((rentableRooms - vacantRooms) / rentableRooms)
          : 0,
      rentCoverage: coverage,
      tenantDepositNet,
      landlordDepositNet,
      depositNetPosition: subMoney(tenantDepositNet, landlordDepositNet),
      totalRoomCount: rooms.length,
      occupiedRoomCount: effectiveLeases.length,
      effectiveLeaseCount: effectiveLeases.length,
    };
  }

  /** 公寓下生效中的租约（ACTIVE + EXPIRED 占用中） */
  private findEffectiveLeases(apartmentId: string) {
    return this.dataSource.getRepository(Lease).find({
      where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
        status,
        room: { apartmentId },
      })),
    });
  }

  /** 公寓当前有效的拿房合同（ACTIVE/EXPIRED，取最新） */
  private findEffectiveMasterLease(apartmentId: string) {
    return this.dataSource.getRepository(MasterLease).findOne({
      where: {
        apartmentId,
        status: In(EFFECTIVE_MASTER_LEASE_STATUSES),
      },
      order: { createdAt: 'DESC' },
    });
  }

  /** 应收：Σ账单（source ∈ {PERIODIC, SETTLEMENT}，剔除 VOID/WRITTEN_OFF，账期落在 [start, end)） */
  private async sumReceivable(
    apartmentId: string,
    start: Date,
    end: Date,
  ): Promise<number> {
    const bills = await this.dataSource.getRepository(Bill).find({
      where: {
        source: In([BillSource.PERIODIC, BillSource.SETTLEMENT]),
        status: Not(In([BillStatus.VOID, BillStatus.WRITTEN_OFF])),
        lease: { room: { apartmentId } },
      },
      relations: { lease: true },
    });
    return addMoney(
      ...bills
        .filter((bill) => this.inPeriod(bill.billingDate, start, end))
        .map((bill) => bill.totalAmount),
    );
  }

  /** 应付：Σ应付（剔除 VOID，账期落在 [start, end)） */
  private async sumPayable(
    apartmentId: string,
    start: Date,
    end: Date,
  ): Promise<number> {
    const expenses = await this.dataSource.getRepository(Expense).find({
      where: {
        status: Not(ExpenseStatus.VOID),
        masterLease: { apartmentId },
      },
    });
    return addMoney(
      ...expenses
        .filter((expense) => this.inPeriod(expense.billingDate, start, end))
        .map((expense) => expense.totalAmount),
    );
  }

  /** 押金净额：租客押金（收 − 扣 − 退）与房东押金（付 − 扣 − 收回） */
  private async calcDepositNets(apartmentId: string) {
    const tenantDeposits = await this.dataSource.getRepository(Deposit).find({
      where: { lease: { room: { apartmentId } } },
    });
    const tenantDepositNet = subMoney(
      addMoney(...tenantDeposits.map((deposit) => deposit.paidAmount)),
      addMoney(
        ...tenantDeposits.map((deposit) =>
          addMoney(deposit.deductedAmount, deposit.refundedAmount),
        ),
      ),
    );
    const landlordDeposits = await this.dataSource
      .getRepository(LandlordDeposit)
      .find({ where: { masterLease: { apartmentId } } });
    const landlordDepositNet = subMoney(
      addMoney(...landlordDeposits.map((deposit) => deposit.paidAmount)),
      addMoney(
        ...landlordDeposits.map((deposit) =>
          addMoney(deposit.deductedAmount, deposit.refundedAmount),
        ),
      ),
    );
    return { tenantDepositNet, landlordDepositNet };
  }

  /** 概览：遍历所有公寓并汇总（v1 直接聚合，不做跨公寓指标拆分） */
  async overview(period: string) {
    const apartments = await this.dataSource.getRepository(Apartment).find();
    const rows: Array<Awaited<ReturnType<LedgerService['apartmentPeriod']>>> =
      [];
    for (const apartment of apartments) {
      rows.push(await this.apartmentPeriod(apartment.id, period));
    }
    return {
      period,
      apartmentCount: rows.length,
      receivable: addMoney(...rows.map((row) => row.receivable)),
      payable: addMoney(...rows.map((row) => row.payable)),
      grossProfit: addMoney(...rows.map((row) => row.grossProfit)),
      utilityDiff: addMoney(...rows.map((row) => row.utilityDiff)),
      vacancyCost: addMoney(...rows.map((row) => row.vacancyCost)),
      depositNetPosition: addMoney(
        ...rows.map((row) => row.depositNetPosition),
      ),
      totalRoomCount: rows.reduce((sum, row) => sum + row.totalRoomCount, 0),
      occupiedRoomCount: rows.reduce(
        (sum, row) => sum + row.occupiedRoomCount,
        0,
      ),
      rows,
    };
  }

  /** 解析 YYYY-MM 账期边界 */
  private resolvePeriod(period: string): PeriodRange {
    const parsed = dayjs.utc(`${period}-01`, 'YYYY-MM-DD');
    if (!parsed.isValid()) throw new NotFoundException('账期格式应为 YYYY-MM');
    return {
      start: parsed.startOf('month').toDate(),
      end: parsed.add(1, 'month').startOf('month').toDate(),
    };
  }

  private inPeriod(date: Date, start: Date, end: Date): boolean {
    const day = dayjs.utc(date);
    return day.isBefore(end, 'day') && !day.isBefore(start, 'day');
  }

  /** 水电差价：分表费用（Σ各房间读数差×分表单价）− 总表费用（读数差×总表单价） */
  private async utilityDiff(
    apartmentId: string,
    start: Date,
    end: Date,
    masterLease: MasterLease | null,
  ): Promise<number> {
    const meters = await this.dataSource.getRepository(Meter).find({
      where: [
        { scope: MeterScope.APARTMENT, apartmentId },
        { scope: MeterScope.ROOM, room: { apartmentId } },
      ],
      relations: { room: true },
    });

    let subMeterTotal = 0;
    let masterMeterTotal = 0;
    const meterReadings = this.dataSource.getRepository(MeterReading);
    for (const meter of meters) {
      const previous = await findReadingAtOrBefore(
        meterReadings,
        meter.id,
        start,
      );
      const current = await findReadingAtOrBefore(meterReadings, meter.id, end);
      const usage = (current?.value ?? 0) - (previous?.value ?? 0);
      const units = Math.max(0, usage) * Number(meter.multiplier ?? 1);

      let unitPrice = 0;
      if (meter.scope === MeterScope.ROOM && meter.roomId) {
        // 分表单价取该房间最新生效租约的单价
        const lease = await this.dataSource.getRepository(Lease).findOne({
          where: {
            status: In(EFFECTIVE_LEASE_STATUSES),
            roomId: meter.roomId,
          },
          order: { createdAt: 'DESC' },
        });
        unitPrice =
          meter.type === MeterType.WATER
            ? (lease?.waterUnitPrice ?? 0)
            : (lease?.powerUnitPrice ?? 0);
        subMeterTotal = addMoney(subMeterTotal, mulMoney(units, unitPrice));
      } else {
        unitPrice =
          meter.type === MeterType.WATER
            ? (masterLease?.waterUnitPrice ?? 0)
            : (masterLease?.powerUnitPrice ?? 0);
        masterMeterTotal = addMoney(
          masterMeterTotal,
          mulMoney(units, unitPrice),
        );
      }
    }
    return subMoney(subMeterTotal, masterMeterTotal);
  }
}
