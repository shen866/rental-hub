import { Injectable, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, In, Not } from 'typeorm';
import { businessDateStart, monthKeyOf } from '../../common/utils/date.util';
import { summarizeDepositTransactions } from '../../common/utils/deposit.util';
import { addMoney, roundMoney, subMoney } from '../../common/utils/money.util';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { BillItem, BillCategory } from '../bills/entities/bill-item.entity';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { DepositTransactionType } from '../leases/entities/deposit-transaction.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../leases/entities/lease.entity';
import { isImportedLeaseManaged } from '../leases';
import {
  ExpenseItem,
  ExpenseCategory,
} from '../expenses/entities/expense-item.entity';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../expenses/entities/expense.entity';
import { LandlordDepositTransactionType } from '../master-leases/entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../master-leases/entities/landlord-deposit.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../master-leases/entities/master-lease.entity';

dayjs.extend(utc);

type PeriodRange = { start: Date; end: Date };

/** 经营台账只读快照：收入、支出和押金均按所选账期的历史事实重建。 */
@Injectable()
export class LedgerService {
  constructor(private readonly dataSource: DataSource) {}

  /** 单公寓账期对账；历史房态无事实源时显式返回 null。 */
  async apartmentPeriod(apartmentId: string, period: string) {
    const apartment = await this.dataSource.getRepository(Apartment).findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    const { start, end } = this.resolvePeriod(period);
    const currentPeriod = monthKeyOf(start) === monthKeyOf(businessDateStart());

    const rooms = (
      await this.dataSource.getRepository(Room).find({
        where: { apartmentId },
        withDeleted: false,
      })
    ).filter(
      (room) =>
        (!room.importBatchId || room.managedAt) &&
        (!room.createdAt || room.createdAt < end),
    );
    const rentableRooms = currentPeriod
      ? rooms.filter((room) => room.status !== RoomStatus.SELF_USE).length
      : null;
    const vacantRooms = currentPeriod
      ? rooms.filter(
          (room) =>
            room.status === RoomStatus.VACANT ||
            room.status === RoomStatus.MAINTENANCE,
        ).length
      : null;

    const leases = (
      await this.dataSource.getRepository(Lease).find({
        where: { room: { apartmentId } },
      })
    ).filter(
      (lease) =>
        lease.status !== LeaseStatus.DRAFT &&
        isImportedLeaseManaged(lease.importHandover) &&
        this.overlapsPeriod(lease.startDate, lease.endDate, start, end),
    );
    const masterLeases = (
      await this.dataSource.getRepository(MasterLease).find({
        where: { apartmentId },
        order: { createdAt: 'DESC' },
      })
    ).filter(
      (masterLease) =>
        masterLease.status !== MasterLeaseStatus.DRAFT &&
        this.overlapsPeriod(
          masterLease.startDate,
          masterLease.endDate,
          start,
          end,
        ),
    );
    const masterLease = masterLeases[0] ?? null;

    const bills = await this.dataSource.getRepository(Bill).find({
      where: {
        source: In([
          BillSource.PERIODIC,
          BillSource.SETTLEMENT,
          BillSource.HISTORY,
        ]),
        status: Not(In([BillStatus.VOID, BillStatus.UNVERIFIED])),
        lease: { room: { apartmentId } },
      },
      relations: { lease: true, items: true },
    });
    const periodBills = bills.filter(
      (bill) =>
        isImportedLeaseManaged(bill.lease?.importHandover) &&
        this.inPeriod(bill.billingDate, start, end),
    );
    const receivable = addMoney(
      ...periodBills.map((bill) => this.operatingReceivable(bill)),
    );
    const writeOffLoss = addMoney(
      ...periodBills
        .filter((bill) => bill.status === BillStatus.WRITTEN_OFF)
        .map((bill) => {
          const original = this.operatingReceivable(bill);
          return subMoney(
            original,
            Math.min(Math.max(bill.paidAmount, 0), original),
          );
        }),
    );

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
      relations: { items: true },
    });
    const periodExpenses = expenses.filter((expense) =>
      this.inPeriod(expense.billingDate, start, end),
    );
    const payable = addMoney(
      ...periodExpenses.map((expense) => expense.totalAmount),
    );
    const utilityDiff = this.utilityDiffFromItems(
      bills
        .filter((bill) => isImportedLeaseManaged(bill.lease?.importHandover))
        .flatMap((bill) => bill.items),
      expenses.flatMap((expense) => expense.items),
      start,
      end,
    );

    const vacancyCost =
      rentableRooms !== null &&
      vacantRooms !== null &&
      rentableRooms > 0 &&
      masterLease
        ? roundMoney(
            this.monthlyRent(masterLease) * (vacantRooms / rentableRooms),
          )
        : null;
    const totalRent = addMoney(
      ...leases.map((lease) => this.monthlyRent(lease)),
    );
    const masterMonthlyRent = masterLease ? this.monthlyRent(masterLease) : 0;
    const rentCoverage =
      masterMonthlyRent > 0 ? roundMoney(totalRent / masterMonthlyRent) : null;

    const tenantDeposits = await this.dataSource.getRepository(Deposit).find({
      where: { lease: { room: { apartmentId } } },
      relations: { transactions: true },
    });
    const tenantSnapshot = summarizeDepositTransactions(
      tenantDeposits.flatMap((deposit) =>
        deposit.transactions.filter(
          (transaction) => transaction.createdAt < end,
        ),
      ),
      {
        paid: DepositTransactionType.CHARGE,
        deducted: DepositTransactionType.DEDUCT,
        refunded: DepositTransactionType.REFUND,
      },
    );
    const tenantDepositNet = subMoney(
      tenantSnapshot.paidAmount,
      addMoney(tenantSnapshot.deductedAmount, tenantSnapshot.refundedAmount),
    );
    const landlordDeposits = await this.dataSource
      .getRepository(LandlordDeposit)
      .find({
        where: { masterLease: { apartmentId } },
        relations: { transactions: true },
      });
    const landlordSnapshot = summarizeDepositTransactions(
      landlordDeposits.flatMap((deposit) =>
        deposit.transactions.filter((transaction) => transaction.paidAt < end),
      ),
      {
        paid: LandlordDepositTransactionType.PAY,
        deducted: LandlordDepositTransactionType.DEDUCT,
        refunded: LandlordDepositTransactionType.RECOVER,
      },
    );
    const landlordDepositNet = subMoney(
      landlordSnapshot.paidAmount,
      addMoney(
        landlordSnapshot.deductedAmount,
        landlordSnapshot.refundedAmount,
      ),
    );
    const occupiedRoomCount = new Set(leases.map((lease) => lease.roomId)).size;

    return {
      apartmentId,
      period,
      receivable,
      writeOffLoss,
      payable,
      grossProfit: subMoney(subMoney(receivable, writeOffLoss), payable),
      utilityDiff,
      vacancyCost,
      occupancy:
        rentableRooms !== null && vacantRooms !== null && rentableRooms > 0
          ? roundMoney((rentableRooms - vacantRooms) / rentableRooms)
          : null,
      rentCoverage,
      tenantDepositNet,
      landlordDepositNet,
      depositNetPosition: subMoney(tenantDepositNet, landlordDepositNet),
      totalRoomCount: rooms.length,
      occupiedRoomCount,
      effectiveLeaseCount: leases.length,
    };
  }

  /** 概览逐公寓重建；所有公寓均不知道历史空置成本时保持 null。 */
  async overview(period: string) {
    const apartments = await this.dataSource.getRepository(Apartment).find();
    const rows: Array<Awaited<ReturnType<LedgerService['apartmentPeriod']>>> =
      [];
    for (const apartment of apartments)
      rows.push(await this.apartmentPeriod(apartment.id, period));
    return {
      period,
      apartmentCount: rows.length,
      receivable: addMoney(...rows.map((row) => row.receivable)),
      writeOffLoss: addMoney(...rows.map((row) => row.writeOffLoss)),
      payable: addMoney(...rows.map((row) => row.payable)),
      grossProfit: addMoney(...rows.map((row) => row.grossProfit)),
      utilityDiff: addMoney(...rows.map((row) => row.utilityDiff)),
      vacancyCost: rows.some((row) => row.vacancyCost !== null)
        ? addMoney(...rows.map((row) => row.vacancyCost ?? 0))
        : null,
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

  /** 应收保留核销账单原收入，只剔除押金条目。 */
  private operatingReceivable(bill: Bill): number {
    return addMoney(
      ...bill.items
        .filter((item) => item.category !== BillCategory.DEPOSIT)
        .map((item) => item.amount),
    );
  }

  /** 水电使用账期条目快照，不按当前合同单价或当前读数重估历史。 */
  private utilityDiffFromItems(
    billItems: BillItem[],
    expenseItems: ExpenseItem[],
    start: Date,
    end: Date,
  ): number {
    const overlaps = (item: BillItem | ExpenseItem) =>
      dayjs.utc(item.periodStart).isBefore(end, 'day') &&
      !dayjs.utc(item.periodEnd).isBefore(start, 'day');
    const subMeterTotal = addMoney(
      ...billItems
        .filter(
          (item) => item.category === BillCategory.UTILITY && overlaps(item),
        )
        .map((item) => item.amount),
    );
    const masterMeterTotal = addMoney(
      ...expenseItems
        .filter(
          (item) => item.category === ExpenseCategory.UTILITY && overlaps(item),
        )
        .map((item) => item.amount),
    );
    return subMoney(subMeterTotal, masterMeterTotal);
  }

  /** 覆盖度统一折算为月租金，避免季付/年付周期金额直接相比。 */
  private monthlyRent(lease: Lease | MasterLease): number {
    return lease.rentAmount / CYCLE_MONTHS[lease.rentCycle];
  }

  private overlapsPeriod(
    contractStart: Date,
    contractEnd: Date | null,
    start: Date,
    end: Date,
  ): boolean {
    return (
      dayjs.utc(contractStart).isBefore(end, 'day') &&
      (!contractEnd || !dayjs.utc(contractEnd).isBefore(start, 'day'))
    );
  }

  private resolvePeriod(period: string): PeriodRange {
    const parsed = dayjs.utc(`${period}-01`, 'YYYY-MM-DD', true);
    if (!parsed.isValid() || parsed.format('YYYY-MM') !== period)
      throw new NotFoundException('账期格式应为 YYYY-MM');
    return {
      start: parsed.startOf('month').toDate(),
      end: parsed.add(1, 'month').startOf('month').toDate(),
    };
  }

  private inPeriod(date: Date, start: Date, end: Date): boolean {
    const day = dayjs.utc(date);
    return day.isBefore(end, 'day') && !day.isBefore(start, 'day');
  }
}
