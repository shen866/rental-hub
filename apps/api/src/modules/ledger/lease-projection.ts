import dayjs from 'dayjs';
import { nextLeaseBillingDate } from '../leases/entities/rental-month';
import { leaseFeesOn } from '../leases/entities/dated-lease-fees';
import { datedTermOn } from '../../common/utils/dated-rates';
import { monthKeyOf } from '../../common/utils/date.util';
import { addMoney } from '../../common/utils/money.util';
import { BillCategory } from '../bills/entities/receivable.types';
import { Bill, BillSource, BillStatus } from '../bills/entities/bill.entity';
import { paymentDateOf, rentMonthStart } from '../bills';
import { billingCycleIndex, firstBillingMonthIndex } from '../leases';
import {
  Lease,
  LeaseStatus,
  leaseRentOn,
  rentChangesForVersion,
} from '../leases/entities/lease.entity';
import { startOfMonth } from './ledger-period';

/** 计算租约在当前账期尚未出账的租金与附加费计划。 */
export function expectedLeaseAmounts(
  leases: Lease[],
  bills: Bill[],
  start: Date,
  end: Date,
) {
  const billsByLease = new Map<string, Bill[]>();
  for (const bill of bills) {
    const group = billsByLease.get(bill.leaseId);
    if (group) group.push(bill);
    else billsByLease.set(bill.leaseId, [bill]);
  }
  const calendars = new Map<string, dayjs.Dayjs[]>();
  let rent = 0;
  let feeIncome = 0;
  for (const lease of leases) {
    if (![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED].includes(lease.status))
      continue;
    const leaseBills = billsByLease.get(lease.id) ?? [];
    const changes = rentChangesForVersion(lease);
    // 只在本次报表内共用普通合同的出账日，租金、费用及已出账判断仍逐约计算。
    const key =
      lease.importHandover || lease.rentChanges?.length
        ? null
        : JSON.stringify([
            lease.startDate,
            lease.billingAnchorDate,
            lease.endDate,
            lease.rentCycle,
            lease.paymentDay,
          ]);
    let dates = key ? calendars.get(key) : undefined;
    if (!dates) {
      dates = periodDates(lease, changes, start, end);
      if (key) calendars.set(key, dates);
    }
    for (const cursor of dates) {
      const hasRent = hasReceivableDraft(
        leaseBills,
        '房租',
        cursor.toDate(),
        BillCategory.RENT,
      );
      if (!hasRent)
        rent = addMoney(rent, leaseRentOn(lease, cursor.format('YYYY-MM-DD')));
      for (const fee of leaseFeesOn(
        lease.fees ?? [],
        changes,
        cursor.toDate(),
      )) {
        if (
          !hasReceivableDraft(
            leaseBills,
            fee.name,
            cursor.toDate(),
            BillCategory.FEE,
          )
        )
          feeIncome = addMoney(feeIncome, fee.amount);
      }
    }
  }
  return { rent, feeIncome };
}

function periodDates(
  lease: Lease,
  changes: ReturnType<typeof rentChangesForVersion>,
  start: Date,
  end: Date,
) {
  const dates: dayjs.Dayjs[] = [];
  const dueDateOf = (date: Date) =>
    paymentDateOf(
      date,
      datedTermOn(date, 'paymentDay', lease.paymentDay, changes),
    );
  const index = Math.max(
    firstBillingMonthIndex(lease),
    billingCycleIndex(lease, start),
  );
  let cursor = rentMonthStart(
    lease.billingAnchorDate ?? lease.startDate,
    index,
  );
  while (
    dayjs.utc(dueDateOf(cursor.toDate())).isBefore(startOfMonth(start), 'day')
  ) {
    cursor = nextLeaseBillingDate(lease, cursor.toDate());
  }
  while (dayjs.utc(dueDateOf(cursor.toDate())).isBefore(end, 'day')) {
    if (
      (!lease.endDate || !cursor.isAfter(dayjs.utc(lease.endDate), 'day')) &&
      !cursor.isBefore(dayjs.utc(lease.startDate), 'day')
    ) {
      dates.push(cursor);
    }
    cursor = nextLeaseBillingDate(lease, cursor.toDate());
  }
  return dates;
}

function hasReceivableDraft(
  bills: Bill[],
  name: string,
  periodStart: Date,
  category: BillCategory,
) {
  return bills.some(
    (bill) =>
      bill.status !== BillStatus.VOID &&
      (bill.name === name ||
        (bill.source === BillSource.HISTORY &&
          category === BillCategory.RENT)) &&
      bill.category === category &&
      monthKeyOf(bill.periodStart) === monthKeyOf(periodStart),
  );
}
