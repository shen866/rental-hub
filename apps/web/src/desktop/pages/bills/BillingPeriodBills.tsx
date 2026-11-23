import { Button, Table, Typography } from 'antd';
import { billTitle, type Bill } from '@rental-hub/api-client';
import { EnumStatusTag, MoneyText } from '../../components';
import { BILL_STATUS } from '../../constants/enums';

/** 展开账期后用紧凑行展示账单类型、金额与结清进度。 */
export default function BillingPeriodBills({
  bills,
  onSelect,
}: {
  bills: Bill[];
  onSelect: (bill: Bill) => void;
}) {
  return (
    <Table<Bill>
      rowKey="id"
      size="small"
      pagination={false}
      dataSource={bills}
      columns={[
        {
          title: '账单',
          render: (_, bill) => (
            <Button type="link" size="small" onClick={() => onSelect(bill)}>
              {billTitle(bill)}
            </Button>
          ),
        },
        {
          title: '账单金额',
          align: 'right',
          render: (_, bill) =>
            bill.confirmation === 'CONFIRMED' ? (
              <MoneyText value={bill.totalAmount} />
            ) : (
              <Typography.Text type="secondary">待确认</Typography.Text>
            ),
        },
        {
          title: '待收 / 待退',
          align: 'right',
          render: (_, bill) =>
            bill.status === 'PENDING' ? (
              '待抄表'
            ) : (
              <MoneyText value={bill.confirmedAmount - bill.paidAmount} />
            ),
        },
        {
          title: '状态',
          render: (_, bill) => (
            <EnumStatusTag map={BILL_STATUS} value={bill.status} />
          ),
        },
      ]}
    />
  );
}
