import type {
  ApartmentPeriodResultDto,
  MonthlyJournalDto,
} from '@rental-hub/api-client';

export const columns = {
  到期应收: (r: ApartmentPeriodResultDto) => r.billProgress.receivable,
  到期应付: (r: ApartmentPeriodResultDto) => r.billProgress.payable,
  经营实收: (r: ApartmentPeriodResultDto) => r.received,
  经营实付: (r: ApartmentPeriodResultDto) => r.paid,
  租客押金: (r: ApartmentPeriodResultDto) => r.tenantDepositNet,
  房东押金: (r: ApartmentPeriodResultDto) => r.landlordDepositNet,
};

export const metrics = {
  实际净流入: (r: ApartmentPeriodResultDto) =>
    (cents(r.received) - cents(r.paid)) / 100,
  ...columns,
  账期应收: (r: ApartmentPeriodResultDto) => r.receivable,
  账期应付: (r: ApartmentPeriodResultDto) => r.payable,
  经营毛利: (r: ApartmentPeriodResultDto) => r.grossProfit,
  空置损失: (r: ApartmentPeriodResultDto) => r.vacancyCost,
  水电差价: (r: ApartmentPeriodResultDto) => r.utilityDiff,
  核销损失: (r: ApartmentPeriodResultDto) => r.writeOffLoss,
};

export const cents = (n: number) => Math.round(n * 100);

/** 逐项以分复算，缺少汇总、金额或出现未知口径时停止对账。 */
export function agrees({ totals, entries }: MonthlyJournalDto) {
  if (
    !totals?.billProgress ||
    !Array.isArray(entries) ||
    entries.some(
      (e) => !Object.hasOwn(columns, e.category) || !Number.isFinite(e.amount),
    )
  )
    return false;
  return Object.entries(columns).every(
    ([key, read]) =>
      Number.isFinite(read(totals)) &&
      entries.reduce(
        (sum, r) => sum + (r.category === key ? cents(r.amount) : 0),
        0,
      ) === cents(read(totals)),
  );
}

export function sum(
  rows: ApartmentPeriodResultDto[],
  read: (r: ApartmentPeriodResultDto) => number,
) {
  return rows.some((r) => read(r) == null)
    ? null
    : rows.reduce((n, r) => n + cents(read(r)), 0) / 100;
}

export function matches(filter: string, category: string) {
  return (
    !filter ||
    filter === category ||
    (filter === '现金流水' && ['经营实收', '经营实付'].includes(category))
  );
}

/** 先确认归属和毛利等式，再按明细复算。未来月份的空置损失允许为空。 */
export function reconciled(
  journal: MonthlyJournalDto,
  id: string,
  period: string,
) {
  const t = journal?.totals;
  return (
    t?.apartmentId === id &&
    (!journal.accruals ||
      (['账期应收', '账期应付'] as const).every(
        (key) =>
          journal.accruals
            ?.filter((row) => row.category === key)
            .reduce((n, row) => n + cents(row.amount), 0) ===
          cents(metrics[key](t)),
      )) &&
    t.period === period &&
    [
      t.receivable,
      t.payable,
      t.expectedReceivable,
      t.expectedPayable,
      t.writeOffLoss,
      t.grossProfit,
      t.utilityDiff,
    ].every(Number.isFinite) &&
    (t.vacancyCost === null || Number.isFinite(t.vacancyCost)) &&
    cents(t.receivable) - cents(t.payable) - cents(t.writeOffLoss) ===
      cents(t.grossProfit) &&
    agrees(journal)
  );
}

/** 明细和整月导出按日期合并，保留各栋同日流水的服务端顺序。 */
export function journalEntries(
  journals: MonthlyJournalDto[],
  category: string,
) {
  return journals
    .flatMap((j) =>
      j.entries
        .filter((e) => matches(category, e.category))
        .map((e) => ({
          ...e,
          id: j.totals.apartmentId,
          name: j.totals.apartmentName,
        })),
    )
    .sort((a, b) => b.day.localeCompare(a.day));
}
