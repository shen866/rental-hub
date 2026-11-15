import { roundMoney } from '../../../common/utils/money.util';
import { rentDay, rentalMonthIndex, rentMonthStart } from './rent-calculator';

/** 首月按实际租赁月天数计费，开通当天计入，最后统一四舍五入到分。 */
export function firstServiceMonthAmount(
  monthlyAmount: number,
  leaseStart: Date | string,
  openingDate: Date | string,
) {
  const month = rentalMonthIndex(leaseStart, openingDate);
  const start = rentMonthStart(leaseStart, month);
  const next = rentMonthStart(leaseStart, month + 1);
  return roundMoney(
    (monthlyAmount * next.diff(rentDay(openingDate), 'day')) /
      next.diff(start, 'day'),
  );
}
