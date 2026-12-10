import { rentDay, rentMonthStart } from '../../bills';
import { CYCLE_MONTHS, RentCycle } from '../../leases/entities/lease.entity';
import { IMPORT_RENT_CYCLES } from './rent-cycle';

export const NEVER_SETTLED = '尚未结清';
export function validBillingMonth(value: string) {
  return value === NEVER_SETTLED || /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** 从指定月结束后的第一个合同周期接续，旧文件缺失截止月时沿用接管日规则。 */
export function billingBoundary(
  month: string | undefined,
  start: string,
  legacyBoundary: string,
) {
  if (!month || !validBillingMonth(month)) return legacyBoundary;
  return month === NEVER_SETTLED
    ? start
    : rentDay(month + '-01')
        .add(1, 'month')
        .format('YYYY-MM-DD');
}

/** 按下个周期起点反推覆盖截止月；从首期开始时明确标为尚未结清。 */
export function exportedBillingMonth(
  next: string | undefined,
  start: string | undefined,
  earliestUnsettled?: string,
) {
  const boundary =
    earliestUnsettled && next && earliestUnsettled < next
      ? earliestUnsettled
      : next;
  if (!boundary || !start || boundary.slice(0, 7) <= start.slice(0, 7))
    return NEVER_SETTLED;
  return rentDay(boundary).subtract(1, 'month').format('YYYY-MM');
}

/** 租客与房东均按合同周期对齐，月底以合同原始日期为锚点。 */
export function firstCycleFrom(start: string, step: number, boundary: string) {
  const months = Math.max(0, rentDay(boundary).diff(rentDay(start), 'month'));
  const index = months - (months % step);
  const candidate = rentMonthStart(start, index);
  return (
    candidate.isBefore(rentDay(boundary), 'day')
      ? rentMonthStart(start, index + step)
      : candidate
  ).format('YYYY-MM-DD');
}

export function firstImportedCycle(
  row: {
    rentCycle?: string;
    settledThroughMonth?: string;
    nextBillingDate?: string;
  },
  start: string,
  today: string,
) {
  const legacy =
    row.nextBillingDate && rentDay(row.nextBillingDate).format('YYYY-MM-DD');
  const step =
    CYCLE_MONTHS[
      IMPORT_RENT_CYCLES[row.rentCycle ?? '月付'] ?? RentCycle.MONTHLY
    ];
  return firstCycleFrom(
    start,
    row.settledThroughMonth ? 1 : step,
    billingBoundary(
      row.settledThroughMonth,
      start,
      legacy && legacy > today ? legacy : today,
    ),
  );
}
