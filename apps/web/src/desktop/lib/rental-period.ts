import dayjs from 'dayjs';

/** 起租日锚定的月末边界，避免月底起租跨二月时漂移。 */
export function isRentalPeriodEnd(startDate: string, date: string) {
  const anchor = dayjs(startDate).startOf('day');
  const next = dayjs(date).startOf('day').add(1, 'day');
  const months =
    (next.year() - anchor.year()) * 12 + next.month() - anchor.month();
  return months > 0 && anchor.add(months, 'month').isSame(next, 'day');
}

/** 当前日期之后最近一个租赁周期结束日。 */
export function nextRentalPeriodEnd(startDate: string, date: string) {
  const anchor = dayjs(startDate).startOf('day');
  const current = dayjs(date).startOf('day');
  let month = Math.max(
    1,
    (current.year() - anchor.year()) * 12 + current.month() - anchor.month(),
  );
  while (anchor.add(month, 'month').subtract(1, 'day').isBefore(current, 'day'))
    month += 1;
  return anchor.add(month, 'month').subtract(1, 'day').format('YYYY-MM-DD');
}
