import dayjs from 'dayjs';
import type { Bill, BillItem } from '@rental-hub/api-client';

const CYCLE_MONTHS: Record<string, number | undefined> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};
type CoverageBill = Pick<Bill, 'status'> & {
  items?: Pick<BillItem, 'category' | 'periodEnd'>[];
};

/** 从接管日和旧账覆盖结束日中计算第一个可接续日。 */
function getCoverageBoundary(takeoverDate: string, bills: CoverageBill[]) {
  return bills
    .filter((bill) => bill.status !== 'VOID')
    .flatMap((bill) => bill.items ?? [])
    .filter((item) => item.category === 'RENT' || item.category === 'FEE')
    .reduce((boundary, item) => {
      const next = dayjs(item.periodEnd).add(1, 'day');
      return next.isAfter(boundary, 'day') ? next : boundary;
    }, dayjs(takeoverDate));
}

/** 保留起租日与付款周期的账期锚点；月末截到当月末，不累积日期漂移。 */
export function getDefaultRentFrom(
  startDate: string,
  takeoverDate: string,
  rentCycle: string | undefined,
  bills: CoverageBill[],
) {
  const cycle = rentCycle ? CYCLE_MONTHS[rentCycle] : undefined;
  if (!cycle) return undefined;
  const start = dayjs(startDate);
  const boundary = getCoverageBoundary(takeoverDate, bills);
  if (!start.isValid() || !boundary.isValid()) return undefined;
  const months =
    (boundary.year() - start.year()) * 12 + boundary.month() - start.month();
  let offset = Math.max(0, Math.floor(months / cycle)) * cycle;
  if (start.add(offset, 'month').isBefore(boundary, 'day')) offset += cycle;
  return start.add(offset, 'month').format('YYYY-MM-DD');
}
