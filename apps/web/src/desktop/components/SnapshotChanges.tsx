import ResizableTable from './ResizableTable';
import { BILL_STATUS, enumLabel } from '../constants/enums';

const labels: Record<string, string> = {
  status: '状态',
  totalAmount: '应收金额',
  paidAmount: '已收金额',
  rentAmount: '每期租金',
  startDate: '起租日',
  endDate: '结束日',
  rentCycle: '付款周期',
  roomId: '房间关联',
  tenantId: '租客关联',
};
const recordOf = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const scalarText = (value: unknown) =>
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean'
    ? String(value)
    : '—';
const valueText = (key: string, value: unknown) =>
  value === null || value === undefined
    ? '—'
    : key === 'status'
      ? enumLabel(BILL_STATUS, scalarText(value))
      : scalarText(value);

/** 将保存的前后事实转换为可读差异，历史值缺失时不推断。 */
export function SnapshotChanges({
  before,
  after,
}: {
  before: unknown;
  after: unknown;
}) {
  const left = recordOf(before);
  const right = recordOf(after);
  const oldValues = { ...left, ...recordOf(left.lease) };
  const newValues = { ...right, ...recordOf(right.lease) };
  const changes = Object.entries(labels)
    .filter(
      ([key]) =>
        oldValues[key] !== newValues[key] &&
        (key in oldValues || key in newValues),
    )
    .map(([key, label]) => ({
      key,
      label,
      before: valueText(key, oldValues[key]),
      after: valueText(key, newValues[key]),
    }));
  const items = (value: unknown) =>
    Array.isArray(value) ? value.map(recordOf) : [];
  const oldItems = items(left.items);
  const newItems = items(right.items);
  for (const item of newItems) {
    const oldItem = oldItems.find((old) => old.id === item.id);
    if (oldItem?.amount !== item.amount)
      changes.push({
        key: scalarText(item.id),
        label: scalarText(item.name ?? '费用'),
        before: valueText('amount', oldItem?.amount),
        after: valueText('amount', item.amount),
      });
  }
  return (
    <ResizableTable
      rowKey="key"
      size="small"
      pagination={false}
      scroll={{ x: 'max-content' }}
      dataSource={changes}
      columns={[
        { title: '项目', dataIndex: 'label', width: 140, minWidth: 100 },
        { title: '修改前', dataIndex: 'before', width: 160, minWidth: 120 },
        { title: '修改后', dataIndex: 'after', width: 160, minWidth: 120 },
      ]}
    />
  );
}
