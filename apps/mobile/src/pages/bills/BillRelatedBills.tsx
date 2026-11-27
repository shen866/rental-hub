import StatusTag from '../../components/StatusTag';
import { List } from 'antd-mobile';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { billStatusLabels } from '../../lib/labels';
import { formatMoney } from '../../lib/format';

/** 从原单查看差额单，也能返回关联原单。 */
export default function BillRelatedBills({
  bill,
  onSelect,
}: {
  bill: BillDetailResponseDto;
  onSelect: (id: string) => void;
}) {
  const related = [
    ...(bill.originalBill ? [bill.originalBill] : []),
    ...bill.adjustmentBills,
  ];
  if (!related.length) return null;
  return (
    <List header="关联单据">
      {related.map((item) => (
        <List.Item
          key={item.id}
          onClick={() => onSelect(item.id)}
          description={`${item.ref} · ${item.note ?? ''}`}
          extra={
            <StatusTag
              status={item.status}
              label={billStatusLabels[item.status]}
            />
          }
        >
          {item.id === bill.originalBill?.id ? '原账单' : item.name} ·{' '}
          {formatMoney(item.totalAmount)}
        </List.Item>
      ))}
    </List>
  );
}
