import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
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
