import { rentDay, rentMonthStart, rentalMonthIndex } from '../../leases';
export { rentDay, rentMonthStart, rentalMonthIndex } from '../../leases';
import {
  addMoney,
  mulMoney,
  roundMoney,
} from '../../../common/utils/money.util';

/** 合同交租日落在本期自然月，短月取月末。 */
export function paymentDateOf(periodStart: Date, paymentDay: number): Date {
  const month = rentDay(periodStart).startOf('month');
  return month.date(Math.min(paymentDay, month.daysInMonth())).toDate();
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
