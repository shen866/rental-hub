import { Button, Card, Space } from 'antd';
import {
  type BillResponseDto,
  type BillDetailResponseDto,
} from '@rental-hub/api-client';
import { EnumStatusTag, MoneyText } from '../../components';
import { BILL_STATUS } from '../../constants/enums';

/** 原单与差额单双向查看，各单据独立办理收退。 */
export function BillRelatedBills({
  detail,
  onSelect,
}: {
  detail: BillDetailResponseDto;
  onSelect: (id: string) => void;
}) {
  const related: BillResponseDto[] = [
    ...(detail.originalBill ? [detail.originalBill] : []),
    ...detail.adjustmentBills,
  ];
  if (!related.length) return null;
  return (
    <Card size="small" title="关联单据" style={{ marginTop: 16 }}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        {related.map((bill) => (
          <Space key={bill.id} wrap>
            <Button type="link" onClick={() => onSelect(bill.id)}>
              {bill.ref}
            </Button>
            {bill.id === detail.originalBill?.id ? '原账单' : bill.name}
            <MoneyText value={bill.totalAmount} />
            <EnumStatusTag map={BILL_STATUS} value={bill.status} />
            {bill.note}
          </Space>
        ))}
      </Space>
    </Card>
  );
}
