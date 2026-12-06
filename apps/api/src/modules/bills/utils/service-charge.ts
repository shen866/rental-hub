import { rentalMonthIndex, rentDay, rentMonthStart } from './rent-calculator';

/** 仅收租金账期覆盖的整月。预约停用时仍依原规则收取停用当月。 */
export function serviceChargePeriod(
  leaseStart: Date | string,
  rent: { periodStart: Date | string; periodEnd: Date | string },
  stopDate: string | null,
) {
  const month = rentalMonthIndex(leaseStart, rent.periodStart);
  const end = rentDay(rent.periodEnd).add(1, 'day');
  const contractNextMonth = rentalMonthIndex(leaseStart, end.toDate());
  const nextMonth = stopDate
    ? Math.min(contractNextMonth, rentalMonthIndex(leaseStart, stopDate) + 1)
    : contractNextMonth;
  if (nextMonth <= month) return null;
  return {
    months: nextMonth - month,
    end: rentMonthStart(leaseStart, nextMonth).subtract(1, 'day').toDate(),
    nextMonth,
  };
}
