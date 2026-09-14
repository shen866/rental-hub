import dayjs from 'dayjs';
import type {
  Bill,
  BillItem,
  Lease,
  MeterReading,
  ImportHandoverDto,
} from '@rental-hub/api-client';

const CYCLE_MONTHS: Record<string, number | undefined> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  YEARLY: 12,
};
type CoverageBill = Pick<Bill, 'status'> & {
  items?: Pick<BillItem, 'category' | 'periodEnd'>[];
};

/** 从数据截止日和旧账覆盖结束日中计算第一个可接续日。 */
function getCoverageBoundary(cutoffDate: string, bills: CoverageBill[]) {
  return bills
    .filter((bill) => bill.status !== 'VOID')
    .flatMap((bill) => bill.items ?? [])
    .filter((item) => item.category === 'RENT' || item.category === 'FEE')
    .reduce((boundary, item) => {
      const next = dayjs(item.periodEnd).add(1, 'day');
      return next.isAfter(boundary, 'day') ? next : boundary;
    }, dayjs(cutoffDate));
}

/** 保留起租日与付款周期的账期锚点；月末截到当月末，不累积日期漂移。 */
export function getDefaultRentFrom(
  startDate: string,
  cutoffDate: string,
  rentCycle: string | undefined,
  bills: CoverageBill[],
) {
  const cycle = rentCycle ? CYCLE_MONTHS[rentCycle] : undefined;
  if (!cycle) return undefined;
  const start = dayjs(startDate);
  const boundary = getCoverageBoundary(cutoffDate, bills);
  if (!start.isValid() || !boundary.isValid()) return undefined;
  const months =
    (boundary.year() - start.year()) * 12 + boundary.month() - start.month();
  let offset = Math.max(0, Math.floor(months / cycle)) * cycle;
  if (start.add(offset, 'month').isBefore(boundary, 'day')) offset += cycle;
  return start.add(offset, 'month').format('YYYY-MM-DD');
}

/** 本租约起租后的读数，按日期倒序排列；数据截止日之后登记的读数同样是事实，不参与过滤。 */
export function getBaselineReadings(
  lease: Pick<Lease, 'id' | 'startDate' | 'importHandover'>,
  readings: MeterReading[],
) {
  if (!lease.importHandover) return [];
  return readings
    .filter((reading) => !reading.leaseId || reading.leaseId === lease.id)
    .filter(
      (reading) => !dayjs(reading.readingDate).isBefore(lease.startDate, 'day'),
    )
    .sort((a, b) => b.readingDate.localeCompare(a.readingDate));
}

/** 默认起算读数：以数据截止日为锚点取最后一条读数；同一天有多条时不代选，交由用户核实。 */
export function getDefaultBaselineReading(
  lease: Pick<Lease, 'id' | 'startDate' | 'importHandover'>,
  readings: MeterReading[],
) {
  const handover = lease.importHandover;
  if (!handover) return undefined;
  const [latest, second] = getBaselineReadings(lease, readings).filter(
    (reading) =>
      dayjs(reading.readingDate).isBefore(handover.cutoffDate, 'day'),
  );
  if (!latest) return undefined;
  if (second && dayjs(latest.readingDate).isSame(second.readingDate, 'day'))
    return undefined;
  return latest;
}

/** 为每份租约生成可核对的默认资料；已确认项和未知金额不改写。 */
export function getDefaultHandover(
  lease: Pick<Lease, 'id' | 'startDate' | 'rentCycle' | 'importHandover'>,
  bills: Bill[],
  water: MeterReading[],
  power: MeterReading[],
) {
  const values: ImportHandoverDto = { confirmed: true };
  const summary: string[] = [];
  const state = lease.importHandover;
  if (
    !state ||
    state.managementStatus === 'MANAGED' ||
    state.occupancy !== '在住'
  )
    return { values, summary };
  if (
    !state.rentFrom &&
    state.rentKnown &&
    state.cycleKnown &&
    state.termType !== '待核实'
  ) {
    values.rentFrom = getDefaultRentFrom(
      lease.startDate,
      state.cutoffDate,
      lease.rentCycle,
      bills,
    );
    if (values.rentFrom) summary.push(`首个新账期：${values.rentFrom}`);
  }
  for (const [prefix, label, readings] of [
    ['water', '水', water],
    ['power', '电', power],
  ] as const) {
    if (state[`${prefix}BillingMode`] || !state[`${prefix}PriceKnown`])
      continue;
    const latest = getDefaultBaselineReading(lease, readings);
    if (!latest) continue;
    values[`${prefix}BillingMode`] = 'METERED';
    values[`${prefix}ReadingId`] = latest.id;
    summary.push(
      `${label}表：${dayjs(latest.readingDate).format('YYYY-MM-DD')} · 读数 ${latest.value}`,
    );
  }
  return { values, summary };
}
