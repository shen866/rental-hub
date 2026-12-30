import { CYCLE_MONTHS, RentCycle } from './rent-cycle';
import { dateKeyOf } from '../common/utils/date.util';
import { roundMoney } from '../common/utils/money.util';
import { datedTermOn } from './dated-rates';

type PeriodTerms = {
  effectiveDate: string;
  rentCycle?: RentCycle;
  rentAmount?: number;
};

export function cycleMonthsOn(
  date: Date | string,
  cycle: RentCycle,
  changes: readonly PeriodTerms[],
) {
  return CYCLE_MONTHS[datedTermOn(date, 'rentCycle', cycle, changes)] ?? 1;
}

/** 租金是每期金额。周期变化沿用最近一次明确的月均租金。 */
export function cycleRentOn(
  date: Date | string,
  amount: number,
  cycle: RentCycle,
  changes: readonly PeriodTerms[],
) {
  const day = dateKeyOf(date);
  const rent = changes.findLast(
    (entry) => entry.effectiveDate <= day && entry.rentAmount !== undefined,
  );
  const originalMonths = rent
    ? cycleMonthsOn(rent.effectiveDate, cycle, changes)
    : (CYCLE_MONTHS[cycle] ?? 1);
  const currentMonths = cycleMonthsOn(date, cycle, changes);
  return roundMoney(
    ((rent?.rentAmount ?? amount) * currentMonths) / originalMonths,
  );
}
