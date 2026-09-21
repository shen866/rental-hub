import { billingValue } from '../bills';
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
import { findReadingAtOrBeforeMonth } from '../../common/utils/meter-readings';
import { Apartment } from '../apartments/entities/apartment.entity';
import {
  Meter,
  MeterScope,
  MeterType,
} from '../apartments/entities/meter.entity';
import { MeterReading } from '../bills/entities/meter-reading.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { BillCategory } from '../bills/entities/bill-item.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../expenses/entities/expense.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
} from '../leases/entities/lease.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import { isImportedLeaseManaged } from '../leases';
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

  /** 单公寓账期对账 */
  async apartmentPeriod(apartmentId: string, period: string) {
    const apartment = await this.dataSource.getRepository(Apartment).findOne({
      where: { id: apartmentId },
      relations: { rooms: true },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');

    const { start, end } = this.resolvePeriod(period);
    const rooms = (
      await this.dataSource.getRepository(Room).find({
        where: { apartmentId },
        withDeleted: false,
      })
    ).filter((room) => !room.importBatchId || room.managedAt);
    const rentableRooms = rooms.filter(
      (room) => room.status !== RoomStatus.SELF_USE,
    ).length;
    const vacantRooms = rooms.filter(
      (room) =>
        room.status === RoomStatus.VACANT ||
        room.status === RoomStatus.MAINTENANCE,
    ).length;

    const effectiveLeases = (
      await this.dataSource.getRepository(Lease).find({
        where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
          status,
          room: { apartmentId },
        })),
      })
    ).filter((lease) => isImportedLeaseManaged(lease.importHandover));
    const masterLease = await this.dataSource
      .getRepository(MasterLease)
      .findOne({
        where: {
          apartmentId,
          status: In(['ACTIVE', 'EXPIRED']),
        },
        order: { createdAt: 'DESC' },
      });

    // 应收按出账日归期，剔除押金账单及混合账单内的押金条目（退租负项不冲减经营收入）。
    const bills = await this.dataSource.getRepository(Bill).find({
      where: {
        source: In([
          BillSource.PERIODIC,
          BillSource.SETTLEMENT,
          BillSource.HISTORY,
        ]),
        status: Not(
          In([BillStatus.VOID, BillStatus.WRITTEN_OFF, BillStatus.UNVERIFIED]),
        ),
        lease: { room: { apartmentId } },
      },
      relations: { lease: true, items: true },
    });
    const receivable = addMoney(
      ...bills
        .filter(
          (bill) =>
            isImportedLeaseManaged(bill.lease?.importHandover) &&
            this.inPeriod(bill.billingDate, start, end),
        )
        .map((bill) =>
          subMoney(
            bill.totalAmount,
            addMoney(
              ...bill.items
                .filter((item) => item.category === BillCategory.DEPOSIT)
                .map((item) => item.amount),
            ),
          ),
        ),
    );

    // 应付 = Σ应付（剔除 VOID，账期 = billingDate 落在 [start, end)）
    const expenses = await this.dataSource.getRepository(Expense).find({
      where: [
        {
          status: Not(ExpenseStatus.VOID),
          source: ExpenseSource.CONTRACT,
          masterLease: { apartmentId },
        },
        {
          status: Not(ExpenseStatus.VOID),
          source: ExpenseSource.MANUAL,
          apartmentId,
        },
      ],
    });
    const payable = addMoney(
      ...expenses
        .filter((expense) => this.inPeriod(expense.billingDate, start, end))
        .map((expense) => expense.totalAmount),
    );

    // 水电差价（收益口径：Σ分表费用 − 总表费用）
    const utilityDiff = await this.utilityDiff(apartmentId, start, end);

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

    return {
      apartmentId,
      period,
      receivable,
      payable,
      grossProfit: subMoney(receivable, payable),
      utilityDiff,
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
    for (const meter of meters) {
      const previous = await this.readingAtOrBefore(meter.id, start);
      const current = await this.readingAtOrBefore(meter.id, end);
      const usage =
        (current ? billingValue(current) : 0) -
        (previous ? billingValue(previous) : 0);
      const units = Math.max(0, usage);

      let unitPrice = 0;
      if (meter.scope === MeterScope.ROOM && meter.roomId) {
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
        const masterLease = await this.dataSource
          .getRepository(MasterLease)
          .findOne({
            where: {
              apartmentId,
              status: In(['ACTIVE', 'EXPIRED']),
            },
            order: { createdAt: 'DESC' },
          });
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

  private async readingAtOrBefore(
    meterId: string,
    date: Date,
  ): Promise<MeterReading | null> {
    return findReadingAtOrBeforeMonth(
      this.dataSource.getRepository(MeterReading),
      meterId,
      date,
    );
  }
}
