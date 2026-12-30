import type { LeaseCharge } from '@rental-hub/api-client';

/** 与合同外服务出账游标对齐。月末起租时，短月的最后一天就是新账期起点。 */
export function unbilledCharge(
  start: string,
  charge: Pick<LeaseCharge, 'startDate' | 'prepaidThrough' | 'nextMonth'>,
) {
  if (charge.prepaidThrough) return false;
  const [year, month, day] = start.slice(0, 10).split('-').map(Number);
  const [y, m, d] = charge.startDate.split('-').map(Number);
  const anchor = Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate());
  const index = Math.max(
    -1,
    (y - year) * 12 + m - month - (d < anchor ? 1 : 0),
  );
  return charge.nextMonth === index;
}
