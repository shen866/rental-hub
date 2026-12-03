import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import {
  addMoney,
  mulMoney,
  roundMoney,
} from '../../../common/utils/money.util';

dayjs.extend(utc);

export const rentDay = (date: Date | string) => dayjs.utc(date).startOf('day');

/** 始终以原始起租日锚定月份，避免月末经过二月后账期漂移。 */
export const rentMonthStart = (start: Date | string, month: number) =>
  rentDay(start).add(month, 'month');

/** 合同交租日落在本期自然月，短月取月末。 */
export function paymentDateOf(periodStart: Date, paymentDay: number): Date {
  const month = rentDay(periodStart).startOf('month');
  return month.date(Math.min(paymentDay, month.daysInMonth())).toDate();
}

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

/** 标准付款周期金额；首期、周期及结算共同使用每期定价语义。 */
export const periodicRentAmount = (amount: number) => roundMoney(amount);

/**
 * 计算付款周期内最终租金：已入住的租赁月收完整月租，日租转换区间使用独立日价。
 * 季付/年付金额按月分配，使用累计金额之差分配分币尾差；转换必须从租赁月边界开始。
 */
export function calculateSettledRent(input: {
  leaseStart: Date | string;
  periodStart: Date | string;
  cycleMonths: number;
  periodAmount: number;
  terminateDate: Date | string;
  dailyStart?: Date | string;
  dailyRent?: number;
}) {
  const startMonth = rentalMonthIndex(input.leaseStart, input.periodStart);
  const end = rentDay(input.terminateDate).add(1, 'day');
  const dailyStart = input.dailyStart ? rentDay(input.dailyStart) : null;
  const amounts = Array.from({ length: input.cycleMonths }, (_, offset) => {
    const start = rentMonthStart(input.leaseStart, startMonth + offset);
    if (!start.isBefore(end)) return 0;
    if (dailyStart && !start.isBefore(dailyStart)) {
      const next = rentMonthStart(input.leaseStart, startMonth + offset + 1);
      const stop = next.isBefore(end) ? next : end;
      return mulMoney(input.dailyRent!, stop.diff(start, 'day'));
    }
    return (
      roundMoney((input.periodAmount * (offset + 1)) / input.cycleMonths) -
      roundMoney((input.periodAmount * offset) / input.cycleMonths)
    );
  });
  return addMoney(...amounts);
}
