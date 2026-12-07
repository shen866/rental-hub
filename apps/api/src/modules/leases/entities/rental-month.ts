import { cycleMonthsOn } from '../../../common/utils/billing-cycle';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  CYCLE_MONTHS,
  type Lease,
  rentChangesForVersion,
} from './lease.entity';
dayjs.extend(utc);

export const rentDay = (date: Date | string) => dayjs.utc(date).startOf('day');

/** 始终以原始起租日锚定月份，避免月末经过二月后账期漂移。 */
export const rentMonthStart = (start: Date | string, month: number) =>
  rentDay(start).add(month, 'month');

/** 找到日期所在的租赁月；一月三十一日起租时三月仍以三十一日为边界。 */
export function rentalMonthIndex(start: Date | string, date: Date | string) {
  const anchor = rentDay(start);
  const target = rentDay(date);
  let index = Math.max(
    0,
    (target.year() - anchor.year()) * 12 + target.month() - anchor.month(),
  );
  if (rentMonthStart(start, index).isAfter(target)) index -= 1;
  return index;
}

type BillingTerms = Pick<
  Lease,
  'startDate' | 'billingAnchorDate' | 'rentCycle' | 'importHandover'
> &
  Partial<Pick<Lease, 'id' | 'termsVersionId' | 'rentChanges'>>;

export function billingMonthsOn(lease: BillingTerms, date: string | Date) {
  return cycleMonthsOn(
    date,
    lease.rentCycle,
    lease.id ? rentChangesForVersion({ ...lease, id: lease.id }) : [],
  );
}

export function nextLeaseBillingDate(
  lease: BillingTerms,
  current: Date | string,
) {
  return rentMonthStart(
    lease.billingAnchorDate ?? lease.startDate,
    rentalMonthIndex(lease.billingAnchorDate ?? lease.startDate, current) +
      billingMonthsOn(lease, current),
  );
}

export function previousLeaseBillingDate(
  lease: BillingTerms,
  date: Date | string,
) {
  const day = rentDay(date);
  return rentMonthStart(
    lease.billingAnchorDate ?? lease.startDate,
    billingCycleIndex(lease, day.subtract(1, 'day').toDate()),
  );
}

/** 迁入时从交接日所在的租赁月出账，旧台账中的非账期日期仍向后对齐合同周期。 */
export function firstBillingMonthIndex(lease: BillingTerms) {
  const from = lease.importHandover?.rentFrom;
  if (
    !from ||
    rentDay(from).isBefore(rentDay(lease.billingAnchorDate ?? lease.startDate))
  )
    return 0;
  const index = rentalMonthIndex(
    lease.billingAnchorDate ?? lease.startDate,
    from,
  );
  if (
    rentMonthStart(lease.billingAnchorDate ?? lease.startDate, index).isSame(
      rentDay(from),
    )
  )
    return index;
  const months = CYCLE_MONTHS[lease.rentCycle];
  return (Math.floor(index / months) + 1) * months;
}

/** 合同出账月份按接续起点推进，接管前的结算保留原合同周期。 */
export function billingCycleIndex(lease: BillingTerms, date: Date | string) {
  const month = rentalMonthIndex(
    lease.billingAnchorDate ?? lease.startDate,
    date,
  );
  const first = firstBillingMonthIndex(lease);
  const origin = month >= first ? first : 0;
  const changes = lease.id
    ? rentChangesForVersion({ ...lease, id: lease.id })
    : [];
  const latestChange = changes.findLast(
    (entry) =>
      entry.rentCycle && !rentDay(entry.effectiveDate).isAfter(rentDay(date)),
  );
  const anchor = latestChange
    ? rentalMonthIndex(
        lease.billingAnchorDate ?? lease.startDate,
        latestChange.effectiveDate,
      )
    : origin;
  const months = cycleMonthsOn(date, lease.rentCycle, changes);
  return anchor + Math.floor((month - anchor) / months) * months;
}

/** 已出账后保留原账期锚点，只跳过整个周期都在更正起租日之前的日期。 */
export function pendingLeaseBillingDay(
  lease: BillingTerms & Pick<Lease, 'nextBillingDate'>,
) {
  const first = rentMonthStart(
    lease.billingAnchorDate ?? lease.startDate,
    firstBillingMonthIndex(lease),
  );
  let day =
    lease.nextBillingDate && rentDay(lease.nextBillingDate).isAfter(first)
      ? rentDay(lease.nextBillingDate)
      : first;
  while (lease.billingAnchorDate && day.isBefore(lease.startDate, 'day')) {
    const next = nextLeaseBillingDate(lease, day.toDate());
    if (next.isAfter(lease.startDate, 'day')) break;
    day = next;
  }
  return day;
}

/** 在游标或签约周期上查找不早于约定日期的出账日。 */
export function nextRentAmendmentDate(
  lease: BillingTerms & Pick<Lease, 'nextBillingDate'>,
  requested?: string,
) {
  let cursor = pendingLeaseBillingDay(lease);
  while (requested && cursor.isBefore(rentDay(requested)))
    cursor = nextLeaseBillingDate(lease, cursor.toDate());
  return cursor.format('YYYY-MM-DD');
}

/** 以起租日锚定付款周期，入住天数包含退租当天。固定租期内的末期以合同到期日截止。 */
export function checkoutRentPeriod(
  lease: BillingTerms & Pick<Lease, 'endDate'>,
  date: Date | string,
) {
  const day = rentDay(date);
  const months = billingMonthsOn(lease, date);
  const index = billingCycleIndex(lease, date);
  const start = rentMonthStart(
    lease.billingAnchorDate ?? lease.startDate,
    index,
  );
  const next = rentMonthStart(
    lease.billingAnchorDate ?? lease.startDate,
    index + months,
  );
  const contractEnd = lease.endDate && rentDay(lease.endDate);
  const end =
    contractEnd && !contractEnd.isBefore(day) && contractEnd.isBefore(next)
      ? contractEnd
      : next.subtract(1, 'day');
  return {
    startDate: start.format('YYYY-MM-DD'),
    occupiedDays: day.diff(start, 'day') + 1,
    remainingDays: end.diff(day, 'day'),
  };
}
