import type { LeaseCorrectionVersionDto } from '@rental-hub/api-client';
import { rentCycleLabels } from '../../../../lib/labels';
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
  if (before.paymentDay !== after.paymentDay && after.paymentDay !== undefined)
    rows.push({
      label: '付款日',
      value: `${before.paymentDay ?? '未录入'} → ${after.paymentDay} 日`,
    });
  if (
    before.depositAmount !== after.depositAmount &&
    after.depositAmount !== undefined
  )
    rows.push({
      label: '房租押金',
      value: `${formatMoney(before.depositAmount)} → ${formatMoney(after.depositAmount)}`,
    });
  if (before.rentCycle !== after.rentCycle && after.rentCycle)
    rows.push({
      label: '付款周期',
      value: `${rentCycleLabels[before.rentCycle ?? ''] ?? '未录入'} → ${rentCycleLabels[after.rentCycle]}`,
    });
  for (const [key, label] of [
    ['startDate', '起租日'],
    ['endDate', '到期日'],
  ] as const) {
    if (after[key] !== undefined && before[key] !== after[key])
      rows.push({
        label,
        value: `${before[key] ?? '不定期'} → ${after[key] ?? '不定期'}`,
      });
  }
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
