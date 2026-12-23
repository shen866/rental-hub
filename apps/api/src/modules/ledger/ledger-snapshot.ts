import dayjs from 'dayjs';
import { cycleMonthsOn, cycleRentOn } from '../../common/utils/billing-cycle';
import {
  businessToday,
  dateKeyOf,
  monthKeyOf,
} from '../../common/utils/date.util';
import { summarizeDepositTransactions } from '../../common/utils/deposit.util';
import { addMoney, roundMoney, subMoney } from '../../common/utils/money.util';
import { Booking } from '../bookings/entities/booking.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import { BillCategory } from '../bills/entities/receivable.types';
import {
  Bill,
  receivableDueDate,
  requireBillAmount,
} from '../bills/entities/bill.entity';
import { recoverableAmount } from '../bills';
import { DepositTransactionType } from '../deposit-accounts/entities/deposit-transaction.entity';
import {
  Lease,
  leaseRentOn,
  rentChangesForVersion,
} from '../leases/entities/lease.entity';
import { ExpenseCategory } from '../expenses/entities/expense-item.entity';
import {
  Expense,
  ExpenseBillKind,
  ExpenseSource,
} from '../expenses/entities/expense.entity';
import { ExpenseEngineService } from '../expenses';
import { LandlordDepositTransactionType } from '../deposit-accounts/entities/landlord-deposit-transaction.entity';
import { LandlordDeposit } from '../deposit-accounts/entities/landlord-deposit.entity';
import {
  MasterLease,
  activeMasterRentChanges,
  correctedMasterRentPeriods,
} from '../master-leases/entities/master-lease.entity';
import type { VacancyDay } from './ledger-queries';
import { inPeriod, startOfMonth } from './ledger-period';
import { expectedLeaseAmounts } from './lease-projection';

type RentCalculator = Pick<
  ExpenseEngineService,
  | 'resolveBillingOrigin'
  | 'nextBillingDate'
  | 'calculateRentAmount'
  | 'rentAmountOn'
>;
/** 仅使用单个公寓的已加载数据重建当月经营指标。 */
export function calculateSnapshot(
  expenseEngine: RentCalculator,
  input: {
    apartmentId: string;
    period: string;
    roomId?: string;
    start: Date;
    end: Date;
    cashEnd: Date;
    today: Date;
    managedRooms: Room[];
    leases: Lease[];
    masterLeases: MasterLease[];
    bills: Bill[];
    retainedDeposits: Booking[];
    expenses: Expense[];
    landlordDeposits: LandlordDeposit[];
    tenantTransactions: { type: DepositTransactionType; amount: number }[];
    vacancies: VacancyDay[];
  },
) {
  const {
    apartmentId,
    period,
    roomId,
    start,
    end,
    cashEnd,
    today,
    managedRooms,
    leases,
    masterLeases,
    bills,
    retainedDeposits,
    expenses,
    landlordDeposits,
    tenantTransactions,
    vacancies,
  } = input;
  const currentPeriod = monthKeyOf(start) === monthKeyOf(today);
  const rooms = managedRooms.filter(
    (room) =>
      room.status !== RoomStatus.EXITED &&
      (!room.createdAt || room.createdAt < end),
  );
  const costRatio = roomId ? (managedRooms[0]?.shareRatio ?? 0) : 1;
  const occupiedRoomCount = rooms.filter(
    ({ status }) =>
      status === RoomStatus.OCCUPIED || status === RoomStatus.PENDING_MOVE_OUT,
  ).length;
  const totalRoomCount = rooms.length;

  const periodBills = bills.filter(
    (bill) =>
      bill.totalAmount !== null &&
      bill.category !== BillCategory.DEPOSIT &&
      inPeriod(receivableDueDate(bill), start, end),
  );
  const actualReceivable = addMoney(
    ...retainedDeposits.map((booking) => booking.depositAmount ?? 0),
    ...periodBills.map(requireBillAmount),
  );
  const expected = expectedLeaseAmounts(leases, bills, start, end);
  const expectedReceivable = addMoney(expected.rent, expected.feeIncome);
  const receivable = addMoney(actualReceivable, expectedReceivable);
  const feeIncome = addMoney(
    ...periodBills
      .filter((bill) => bill.category === BillCategory.FEE)
      .map(requireBillAmount),
    expected.feeIncome,
  );
  const writeOffLoss = addMoney(...periodBills.map(recoverableAmount));

  const periodExpenseItems = expenses.flatMap((expense) =>
    expense.items.filter((item) => inPeriod(item.periodStart, start, end)),
  );
  const actualPayable = addMoney(
    ...periodExpenseItems.map((item) => item.amount),
  );
  const expectedPayable = expectedMasterRent(
    expenseEngine,
    masterLeases,
    expenses,
    start,
    end,
  );
  const payable = roundMoney((actualPayable + expectedPayable) * costRatio);
  const utilityDiff = roundMoney(
    subMoney(
      addMoney(
        ...periodBills
          .filter((bill) => bill.category === BillCategory.UTILITY)
          .map(requireBillAmount),
      ),
      periodExpenseItems
        .filter((item) => item.category === ExpenseCategory.UTILITY)
        .reduce((sum, item) => addMoney(sum, item.amount), 0) * costRatio,
    ),
  );

  const vacancy =
    start > today
      ? { days: null, cost: null }
      : vacancyCost(expenseEngine, vacancies, masterLeases);
  const tenantSnapshot = summarizeDepositTransactions(tenantTransactions, {
    paid: DepositTransactionType.CHARGE,
    deducted: DepositTransactionType.DEDUCT,
    refunded: DepositTransactionType.REFUND,
  });
  const tenantDepositNet = subMoney(
    tenantSnapshot.paidAmount,
    addMoney(tenantSnapshot.deductedAmount, tenantSnapshot.refundedAmount),
  );
  const landlordSnapshot = summarizeDepositTransactions(
    landlordDeposits.flatMap((deposit) =>
      deposit.transactions.filter(
        (transaction) => transaction.paidAt < cashEnd,
      ),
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
  // 存量指标取同一业务日，月内已结束的合同仍参与上面的账期收支。
  const rentDate = currentPeriod
    ? dateKeyOf(today)
    : dayjs.utc(end).subtract(1, 'day').format('YYYY-MM-DD');
  const effectiveLeases = leases.filter((lease) =>
    effectiveOn(lease, rentDate),
  );
  const masterLease = masterLeases.find((master) =>
    effectiveOn(master, rentDate),
  );
  const totalRent = addMoney(
    ...effectiveLeases.map(
      (lease) =>
        leaseRentOn(lease, rentDate) /
        cycleMonthsOn(rentDate, lease.rentCycle, rentChangesForVersion(lease)),
    ),
  );
  const masterMonthlyRent = masterLease
    ? cycleRentOn(
        rentDate,
        masterLease.rentAmount,
        masterLease.rentCycle,
        activeMasterRentChanges(masterLease),
      ) /
      cycleMonthsOn(
        rentDate,
        masterLease.rentCycle,
        activeMasterRentChanges(masterLease),
      )
    : 0;

  return {
    apartmentId,
    ...(roomId
      ? {
          roomId,
          remaining: addMoney(
            ...periodBills
              .filter((b) =>
                ['UNPAID', 'PARTIAL', 'PENDING'].includes(b.status),
              )
              .map((b) =>
                Math.max(0, subMoney(b.confirmedAmount ?? 0, b.paidAmount)),
              ),
          ),
        }
      : {}),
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
      masterMonthlyRent > 0 ? roundMoney(totalRent / masterMonthlyRent) : null,
    tenantDepositNet,
    landlordDepositNet,
    depositNetPosition: subMoney(tenantDepositNet, landlordDepositNet),
    totalRoomCount,
    occupiedRoomCount,
    effectiveLeaseCount: effectiveLeases.length,
  };
}

/** 计算上游尚未出账的租金计划，免租与递增沿用应付引擎。 */
function expectedMasterRent(
  expenseEngine: RentCalculator,
  masters: MasterLease[],
  expenses: Expense[],
  start: Date,
  end: Date,
) {
  let expected = 0;
  for (const master of masters) {
    const revisedPeriods = new Map(
      correctedMasterRentPeriods(master).map((period) => [
        period.expenseId,
        period,
      ]),
    );
    const origin = expenseEngine.resolveBillingOrigin(master);
    let cursor = dayjs.utc(origin);
    while (cursor.isBefore(startOfMonth(start), 'day'))
      cursor = dayjs.utc(
        expenseEngine.nextBillingDate(master, cursor.toDate()),
      );
    while (
      cursor.isBefore(end, 'day') &&
      !cursor.isAfter(dayjs.utc(master.endDate), 'day')
    ) {
      const exists = expenses.some((expense) => {
        if (
          expense.masterLeaseId !== master.id ||
          expense.source !== ExpenseSource.CONTRACT ||
          expense.adjustsExpenseId
        )
          return false;
        const revised = revisedPeriods.get(expense.id);
        return revised
          ? revised.start === dateKeyOf(cursor.toDate())
          : expense.billKind === ExpenseBillKind.RENT &&
              monthKeyOf(expense.periodStart) === monthKeyOf(cursor.toDate());
      });
      if (!exists)
        expected = addMoney(
          expected,
          expenseEngine.calculateRentAmount(master, cursor.toDate()),
        );
      cursor = dayjs.utc(
        expenseEngine.nextBillingDate(master, cursor.toDate()),
      );
    }
  }
  return expected;
}

/** 只对有效拿房期间的空置日计算成本，缺失历史房态时返回未知。 */
function vacancyCost(
  expenseEngine: RentCalculator,
  rows: VacancyDay[],
  contracts: MasterLease[],
) {
  let days = 0;
  let cost: number | null = 0;
  for (const row of rows) {
    const date = dayjs.utc(row.day);
    const contract = contracts.find((c) => effectiveOn(c, row.day));
    if (!contract) continue;
    if (!row.status) return { days: null, cost: null };
    if (!row.vacant) continue;
    days++;
    if (row.share === null) cost = null;
    else if (
      cost !== null &&
      !date.isBefore(contract.rentStartDate ?? contract.startDate, 'day')
    )
      cost +=
        (expenseEngine.rentAmountOn(contract, row.day) * Number(row.share)) /
        cycleMonthsOn(
          row.day,
          contract.rentCycle,
          activeMasterRentChanges(contract),
        ) /
        date.daysInMonth();
  }
  return { days, cost: cost === null ? null : roundMoney(cost) };
}

/** 合同起止日均含当日，实际退出或交接从上海业务日当天起生效。 */
function effectiveOn(contract: Lease | MasterLease, day: string) {
  return (
    dateKeyOf(contract.startDate) <= day &&
    (!contract.endDate || dateKeyOf(contract.endDate) >= day) &&
    (!contract.terminatedAt || day < businessToday(contract.terminatedAt))
  );
}
