import { Injectable, NotFoundException } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, In, Not } from 'typeorm';
import { businessDateStart, monthKeyOf } from '../../common/utils/date.util';
import { summarizeDepositTransactions } from '../../common/utils/deposit.util';
import { addMoney, roundMoney, subMoney } from '../../common/utils/money.util';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { BillCategory } from '../bills/entities/receivable.types';
import {
  Bill,
  BillSource,
  BillStatus,
  requireBillAmount,
} from '../bills/entities/bill.entity';
import { rentMonthStart, rentalMonthIndex } from '../bills';
import { DepositTransactionType } from '../leases/entities/deposit-transaction.entity';
import { Deposit } from '../leases/entities/deposit.entity';
import {
  CYCLE_MONTHS,
  Lease,
  LeaseStatus,
} from '../leases/entities/lease.entity';
import { isImportedLeaseManaged } from '../leases';
import { ExpenseCategory } from '../expenses/entities/expense-item.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
  ExpenseStatus,
} from '../expenses/entities/expense.entity';
import { ExpenseEngineService } from '../expenses';
import { LandlordDepositTransactionType } from '../master-leases/entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../master-leases/entities/landlord-deposit.entity';
import { MasterLease } from '../master-leases/entities/master-lease.entity';

dayjs.extend(utc);

type PeriodRange = { start: Date; end: Date };

@Injectable()
export class LedgerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly expenseEngine: ExpenseEngineService,
  ) {}

  async apartmentPeriod(apartmentId: string, period: string) {
    const apartment = await this.dataSource.getRepository(Apartment).findOne({
      where: { id: apartmentId },
    });
    if (!apartment) throw new NotFoundException('公寓不存在');
    return this.snapshot({ apartmentId, period });
  }

  /** 单元级经营下钻；上游费用按房间分摊比例计算。 */
  async roomPeriod(roomId: string, period: string) {
    const room = await this.dataSource.getRepository(Room).findOne({
      where: { id: roomId },
    });
    if (!room) throw new NotFoundException('房间不存在');
    return this.snapshot({ apartmentId: room.apartmentId, roomId, period });
  }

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
      expectedReceivable: addMoney(
        ...rows.map((row) => row.expectedReceivable),
      ),
      expectedPayable: addMoney(...rows.map((row) => row.expectedPayable)),
      writeOffLoss: addMoney(...rows.map((row) => row.writeOffLoss)),
      payable: addMoney(...rows.map((row) => row.payable)),
      grossProfit: addMoney(...rows.map((row) => row.grossProfit)),
      utilityDiff: addMoney(...rows.map((row) => row.utilityDiff)),
      feeIncome: addMoney(...rows.map((row) => row.feeIncome)),
      vacancyCost: rows.some((row) => row.vacancyCost !== null)
        ? addMoney(...rows.map((row) => row.vacancyCost ?? 0))
        : null,
      vacancyDays: rows.reduce((sum, row) => sum + row.vacancyDays, 0),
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

  /** 按费用账期重建实际发生额，并补充尚未出账的合同计划。 */
  private async snapshot(input: {
    apartmentId: string;
    roomId?: string;
    period: string;
  }) {
    const { apartmentId, roomId, period } = input;
    const { start, end } = this.resolvePeriod(period);
    const today = businessDateStart();
    const currentPeriod = monthKeyOf(start) === monthKeyOf(today);
    const managedRooms = (
      await this.dataSource.getRepository(Room).find({
        where: { apartmentId, ...(roomId ? { id: roomId } : {}) },
      })
    ).filter((room) => !room.importBatchId || room.managedAt);
    const roomIds = managedRooms.map((room) => room.id);
    const rooms = managedRooms.filter(
      (room) =>
        room.status !== RoomStatus.EXITED &&
        (!room.createdAt || room.createdAt < end),
    );
    const costRatio = roomId ? (managedRooms[0]?.shareRatio ?? 0) : 1;
    const occupiedRoomCount = rooms.filter(
      (room) => room.status === RoomStatus.OCCUPIED,
    ).length;
    const totalRoomCount = rooms.length;

    const leases = (
      await this.dataSource.getRepository(Lease).find({
        where: { room: { apartmentId, ...(roomId ? { id: roomId } : {}) } },
        relations: { room: true, fees: true },
      })
    ).filter(
      (lease) =>
        ![
          LeaseStatus.DRAFT,
          LeaseStatus.PENDING_PAYMENT,
          LeaseStatus.VOID,
        ].includes(lease.status) &&
        isImportedLeaseManaged(lease.importHandover) &&
        this.overlapsPeriod(lease.startDate, lease.endDate, start, end),
    );
    const masterLeases = (
      await this.dataSource.getRepository(MasterLease).find({
        where: { apartmentId },
        order: { createdAt: 'DESC' },
      })
    ).filter((master) =>
      this.overlapsPeriod(master.startDate, master.endDate, start, end),
    );
    const masterLease = masterLeases[0] ?? null;

    const bills = roomIds.length
      ? await this.dataSource.getRepository(Bill).find({
          where: {
            source: In([
              BillSource.INITIAL,
              BillSource.PERIODIC,
              BillSource.EXTRA,
              BillSource.SETTLEMENT,
              BillSource.HISTORY,
            ]),
            status: Not(In([BillStatus.VOID, BillStatus.UNVERIFIED])),
            lease: { roomId: In(roomIds) },
          },
          relations: { lease: true },
        })
      : [];
    const periodReceivableDrafts = bills.flatMap((bill) =>
      [bill]
        .filter(
          (item) =>
            item.totalAmount !== null &&
            item.category !== BillCategory.DEPOSIT &&
            this.inPeriod(item.periodStart, start, end),
        )
        .map((item) => ({ bill, item })),
    );
    const actualReceivable = addMoney(
      ...periodReceivableDrafts.map(({ item }) => requireBillAmount(item)),
    );
    const expected = this.expectedLeaseAmounts(leases, bills, start, end);
    const expectedReceivable = addMoney(expected.rent, expected.feeIncome);
    const receivable = addMoney(actualReceivable, expectedReceivable);
    const feeIncome = addMoney(
      ...periodReceivableDrafts
        .filter(({ item }) => item.category === BillCategory.FEE)
        .map(({ item }) => requireBillAmount(item)),
      expected.feeIncome,
    );
    const writeOffLoss = addMoney(
      ...periodReceivableDrafts
        .filter(({ bill }) => bill.status === BillStatus.WRITTEN_OFF)
        .map(({ bill, item }) =>
          subMoney(
            requireBillAmount(item),
            Math.min(Math.max(bill.paidAmount, 0), requireBillAmount(item)),
          ),
        ),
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
    const periodExpenseItems = expenses.flatMap((expense) =>
      expense.items.filter((item) =>
        this.inPeriod(item.periodStart, start, end),
      ),
    );
    const actualPayable = addMoney(
      ...periodExpenseItems.map((item) => item.amount),
    );
    const expectedPayable = this.expectedMasterRent(
      masterLeases,
      expenses,
      start,
      end,
    );
    const payable = roundMoney((actualPayable + expectedPayable) * costRatio);
    const utilityDiff = roundMoney(
      subMoney(
        periodReceivableDrafts
          .filter(({ item }) => item.category === BillCategory.UTILITY)
          .reduce((sum, { item }) => addMoney(sum, requireBillAmount(item)), 0),
        periodExpenseItems
          .filter((item) => item.category === ExpenseCategory.UTILITY)
          .reduce((sum, item) => addMoney(sum, item.amount), 0) * costRatio,
      ),
    );

    const vacancy = this.vacancyCost({
      rooms,
      masterLease,
      start,
      end,
      today,
      currentPeriod,
      roomId,
    });
    const tenantDeposits = await this.dataSource.getRepository(Deposit).find({
      where: {
        lease: { room: { apartmentId, ...(roomId ? { id: roomId } : {}) } },
      },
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
    const landlordDepositNet = roundMoney(
      subMoney(
        landlordSnapshot.paidAmount,
        addMoney(
          landlordSnapshot.deductedAmount,
          landlordSnapshot.refundedAmount,
        ),
      ) * costRatio,
    );
    const totalRent = addMoney(
      ...leases.map((lease) => this.monthlyRent(lease)),
    );
    const masterMonthlyRent = masterLease ? this.monthlyRent(masterLease) : 0;

    return {
      apartmentId,
      ...(roomId ? { roomId } : {}),
      period,
      receivable,
      expectedReceivable,
      expectedPayable: roundMoney(expectedPayable * costRatio),
      writeOffLoss,
      payable,
      grossProfit: subMoney(subMoney(receivable, writeOffLoss), payable),
      utilityDiff,
      feeIncome,
      vacancyCost: vacancy.cost,
      vacancyDays: vacancy.days,
      occupancy:
        currentPeriod && totalRoomCount > 0
          ? roundMoney(occupiedRoomCount / totalRoomCount)
          : null,
      rentCoverage:
        masterMonthlyRent > 0
          ? roundMoney(totalRent / masterMonthlyRent)
          : null,
      tenantDepositNet,
      landlordDepositNet,
      depositNetPosition: subMoney(tenantDepositNet, landlordDepositNet),
      totalRoomCount,
      occupiedRoomCount,
      effectiveLeaseCount: leases.length,
    };
  }

  /** 计算租约在当前账期尚未出账的租金与附加费计划。 */
  private expectedLeaseAmounts(
    leases: Lease[],
    bills: Bill[],
    start: Date,
    end: Date,
  ) {
    let rent = 0;
    let feeIncome = 0;
    for (const lease of leases) {
      if (
        ![
          LeaseStatus.ACTIVE,
          LeaseStatus.RENEWING,
          LeaseStatus.EXPIRED,
        ].includes(lease.status)
      )
        continue;
      const months = CYCLE_MONTHS[lease.rentCycle];
      let index = Math.max(
        0,
        Math.floor(rentalMonthIndex(lease.startDate, start) / months) * months,
      );
      let cursor = rentMonthStart(lease.startDate, index);
      while (cursor.isBefore(startOfMonth(start), 'day')) {
        index += months;
        cursor = rentMonthStart(lease.startDate, index);
      }
      while (cursor.isBefore(end, 'day')) {
        if (
          (!lease.endDate ||
            !cursor.isAfter(dayjs.utc(lease.endDate), 'day')) &&
          !cursor.isBefore(dayjs.utc(lease.startDate), 'day')
        ) {
          const hasRent = this.hasReceivableDraft(
            bills,
            lease.id,
            '房租',
            cursor.toDate(),
            BillCategory.RENT,
          );
          if (!hasRent) rent = addMoney(rent, lease.rentAmount);
          for (const fee of lease.fees ?? []) {
            if (
              !this.hasReceivableDraft(
                bills,
                lease.id,
                fee.name,
                cursor.toDate(),
                BillCategory.FEE,
              )
            )
              feeIncome = addMoney(feeIncome, fee.amount);
          }
        }
        index += months;
        cursor = rentMonthStart(lease.startDate, index);
      }
    }
    return { rent, feeIncome };
  }

  /** 计算上游尚未出账的租金计划，免租与递增沿用应付引擎。 */
  private expectedMasterRent(
    masters: MasterLease[],
    expenses: Expense[],
    start: Date,
    end: Date,
  ) {
    let expected = 0;
    for (const master of masters) {
      const months = CYCLE_MONTHS[master.rentCycle];
      const origin = this.expenseEngine.resolveBillingOrigin(master);
      let cursor = dayjs.utc(origin);
      while (cursor.isBefore(startOfMonth(start), 'day'))
        cursor = dayjs.utc(
          this.expenseEngine.shiftBillingDate(master, cursor.toDate(), months),
        );
      while (
        cursor.isBefore(end, 'day') &&
        !cursor.isAfter(dayjs.utc(master.endDate), 'day')
      ) {
        const exists = expenses.some(
          (expense) =>
            expense.masterLeaseId === master.id &&
            expense.source === ExpenseSource.CONTRACT &&
            expense.billKind === ExpenseBillKind.RENT &&
            monthKeyOf(expense.periodStart) === monthKeyOf(cursor.toDate()),
        );
        if (!exists)
          expected = addMoney(
            expected,
            this.expenseEngine.calculateRentAmount(master, cursor.toDate()),
          );
        cursor = dayjs.utc(
          this.expenseEngine.shiftBillingDate(master, cursor.toDate(), months),
        );
      }
    }
    return expected;
  }

  /** 仅对当前月按真实空置起算日累计；历史房态未知时返回 null。 */
  private vacancyCost(input: {
    rooms: Room[];
    masterLease: MasterLease | null;
    start: Date;
    end: Date;
    today: Date;
    currentPeriod: boolean;
    roomId?: string;
  }) {
    const { rooms, masterLease, start, end, today, currentPeriod } = input;
    if (!currentPeriod || !masterLease) return { cost: null, days: 0 };
    const dailyRent =
      this.expenseEngine.calculateRentAmount(masterLease, today) /
      CYCLE_MONTHS[masterLease.rentCycle] /
      dayjs.utc(today).daysInMonth();
    let days = 0;
    let cost = 0;
    for (const room of rooms) {
      if (!room.vacantSince || room.status !== RoomStatus.VACANT) continue;
      const vacantSince = dayjs.utc(room.vacantSince);
      const from = vacantSince.isAfter(start, 'day')
        ? vacantSince
        : dayjs.utc(start);
      const tomorrow = dayjs.utc(today).add(1, 'day');
      const to = tomorrow.isBefore(end, 'day') ? tomorrow : dayjs.utc(end);
      const vacantDays = Math.max(0, to.diff(from, 'day'));
      days += vacantDays;
      cost += dailyRent * room.shareRatio * vacantDays;
    }
    return { cost: roundMoney(cost), days };
  }

  private hasReceivableDraft(
    bills: Bill[],
    leaseId: string,
    name: string,
    periodStart: Date,
    category: BillCategory,
  ) {
    return bills.some(
      (bill) =>
        bill.leaseId === leaseId &&
        bill.status !== BillStatus.VOID &&
        [bill].some(
          (item) =>
            item.name === name &&
            item.category === category &&
            monthKeyOf(item.periodStart) === monthKeyOf(periodStart),
        ),
    );
  }

  private monthlyRent(lease: Lease | MasterLease): number {
    return lease.rentAmount / CYCLE_MONTHS[lease.rentCycle];
  }

  private overlapsPeriod(
    contractStart: Date,
    contractEnd: Date | null,
    start: Date,
    end: Date,
  ) {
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

  private inPeriod(date: Date, start: Date, end: Date) {
    const day = dayjs.utc(date);
    return (
      day.isBefore(end, 'day') && !day.isBefore(startOfMonth(start), 'day')
    );
  }
}

function startOfMonth(date: Date) {
  return dayjs.utc(date).startOf('month');
}
