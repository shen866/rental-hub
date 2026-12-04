import { Tag, List } from 'antd-mobile';
import type { BillDetailResponseDto } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../lib/status-color';
import { billStatusLabels } from '../../../lib/labels';
import { formatMoney } from '../../../lib/format';
import layoutStyles from '../../../styles/layout.module.css';
import statusStyles from '../../../styles/status-tag.module.css';

/** 从原单查看差额单，也能返回关联原单。 */
export default function BillRelatedBills({
  bill,
  onSelect,
}: {
  bill: BillDetailResponseDto;
  onSelect: (statementId: string, id: string) => void;
}) {
  const related = [
    ...(bill.originalBill ? [bill.originalBill] : []),
    ...bill.adjustmentBills,
  ];
  if (!related.length) return null;
  return (
    <List className={layoutStyles.rowList} header="关联单据">
      {related.map((item) => (
        <List.Item
          key={item.id}
          onClick={
            item.statementId
              ? () => onSelect(item.statementId, item.id)
              : undefined
          }
          description={`${item.ref} · ${item.note ?? ''}`}
          extra={
            <Tag
              className={statusStyles.statusTag}
              color={mobileStatusColor(item.status)}
              fill="outline"
            >
              {billStatusLabels[item.status] ?? item.status}
            </Tag>
          }
        >
          {item.id === bill.originalBill?.id ? '原费用' : item.name} ·
          {formatMoney(item.totalAmount)}
        </List.Item>
      ))}
    </List>
  );
}
