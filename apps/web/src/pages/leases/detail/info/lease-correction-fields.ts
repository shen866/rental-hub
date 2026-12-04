import type { LeaseCorrectionVersionDto } from '@rental-hub/api-client';
import { formatMoney } from '../../../../lib/format';

export const correctionAmounts = [
  { key: 'rentAmount', label: '每期租金', unit: '元' },
  { key: 'waterUnitPrice', label: '水费单价', unit: '元/吨' },
  { key: 'powerUnitPrice', label: '电费单价', unit: '元/度' },
] as const;

/** 预览和历史记录按字段显示本次实际修改的内容。 */
export function correctionChanges(
  before: Partial<LeaseCorrectionVersionDto>,
  after: Partial<LeaseCorrectionVersionDto>,
) {
  const rows: { label: string; value: string }[] = correctionAmounts
    .filter(({ key }) => before[key] !== after[key])
    .map(({ key, label, unit }) => ({
      label,
      value: `${before[key]} → ${after[key]} ${unit}`,
    }));
  const oldFees = new Map(before.fees?.map((f) => [f.name, f.amount]));
  const newFees = new Map(after.fees?.map((f) => [f.name, f.amount]));
  for (const name of new Set([...oldFees.keys(), ...newFees.keys()])) {
    if (oldFees.get(name) !== newFees.get(name))
      rows.push({
        label: name,
        value: `${oldFees.has(name) ? formatMoney(oldFees.get(name)) : '无'} → ${newFees.has(name) ? formatMoney(newFees.get(name)) : '无'}`,
      });
  }
  if (before.note !== after.note)
    rows.push({
      label: '备注',
      value: `${before.note || '无'} → ${after.note || '无'}`,
    });
  return rows;
}
