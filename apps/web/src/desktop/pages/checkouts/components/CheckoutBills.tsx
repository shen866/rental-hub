import { useState } from 'react';
import { Alert, Button, Space, Table, Typography } from 'antd';
import type { Bill } from '@rental-hub/api-client';
import { usePermission } from '../../../auth/AuthContext';
import { formatAmount, formatDate } from '../../../lib/format';
import { getErrorMessage } from '../../../lib/http';
import BillPaymentModal from '../../bills/BillPaymentModal';

/** 展示会阻止本次退租的账单，收款后保留现场验收表单。 */
export default function CheckoutBills({
  bills,
  loading,
  error,
  onRetry,
}: {
  bills?: Bill[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}) {
  const has = usePermission();
  const [selected, setSelected] = useState<Bill | null>(null);
  const remaining = (bill: Bill) => bill.totalAmount - bill.paidAmount;
  const total = bills?.reduce((sum, bill) => sum + remaining(bill), 0);
  return (
    <Space orientation="vertical" style={{ width: '100%', marginBottom: 16 }}>
      <Typography.Text strong>
        历史未结清账单{bills && !error ? ' · 待收 ¥' + formatAmount(total) : ''}
      </Typography.Text>
      {error ? (
        <Alert
          type="error"
          title={getErrorMessage(error)}
          action={<Button onClick={onRetry}>重新加载</Button>}
        />
      ) : (
        <Table<Bill>
          size="small"
          loading={loading}
          rowKey="id"
          dataSource={bills}
          pagination={false}
          locale={{ emptyText: loading ? '正在核对账单' : '历史账单已结清' }}
          columns={[
            { title: '费用', dataIndex: 'name' },
            { title: '应收日期', dataIndex: 'dueDate', render: formatDate },
            {
              title: '应收（元）',
              dataIndex: 'totalAmount',
              align: 'right',
              render: formatAmount,
            },
            {
              title: '已收（元）',
              dataIndex: 'paidAmount',
              align: 'right',
              render: formatAmount,
            },
            {
              title: '待收（元）',
              align: 'right',
              render: (_, bill) => formatAmount(remaining(bill)),
            },
            {
              title: '操作',
              render: (_, bill) =>
                has('payment:collect') ? (
                  <Button
                    type="link"
                    disabled={loading}
                    onClick={() => setSelected(bill)}
                  >
                    收款
                  </Button>
                ) : (
                  '需收款权限'
                ),
            },
          ]}
        />
      )}
      <BillPaymentModal
        paymentBill={selected}
        onClose={() => setSelected(null)}
      />
    </Space>
  );
}
