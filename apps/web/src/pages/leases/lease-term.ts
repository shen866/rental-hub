import dayjs from 'dayjs';

/** 固定租期包含起租日，沿用合同的整月到期规则。 */
export function leaseEndDate(startDate?: string, months?: string) {
  if (!startDate || !months || !/^[1-9]\d*$/.test(months)) return '';
  const end = dayjs(startDate).add(Number(months), 'month').subtract(1, 'day');
  return end.isValid() && end.year() <= 9999 ? end.format('YYYY-MM-DD') : '';
}

export function leaseTermMonths(start?: string, end?: string | null) {
  if (!start || !end) return undefined;
  const next = dayjs(end).add(1, 'day');
  const first = dayjs(start);
  const months = String(
    (next.year() - first.year()) * 12 + next.month() - first.month(),
  );
  return leaseEndDate(start, months) === end.slice(0, 10) ? months : undefined;
}

export const termRule = (startDate?: string) => ({
  validator: (_: unknown, value?: string) =>
    !value || leaseEndDate(startDate || '2000-01-01', value) !== ''
      ? Promise.resolve()
      : Promise.reject(new Error('请输入有效的整月租期')),
});
