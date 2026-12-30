export const signingSteps = [
  { id: 'room', label: '选择房间' },
  { id: 'tenant', label: '租客与租期' },
  { id: 'fees', label: '租金与费用' },
  { id: 'review', label: '核对签约' },
];

/** 租期按自然月计算，目标月缺少同一天时先取月末，再减一天。 */
export function termEnd(start: string, months: number) {
  if (!start || !Number.isInteger(months) || months < 1) return '';
  const d = new Date(start);
  const year = d.getUTCFullYear(),
    month = d.getUTCMonth() + months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const end = new Date(
    Date.UTC(year, month, Math.min(last, d.getUTCDate()) - 1),
  );
  return end.getUTCFullYear() <= 9999 ? end.toISOString().slice(0, 10) : '';
}
