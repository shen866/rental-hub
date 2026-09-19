import { useState } from 'react';
import { Alert, App, Button, Drawer, Space, Table } from 'antd';
import {
  useBillsControllerFailures,
  useBillsControllerRetryFailure,
  useExpensesControllerFailures,
  useExpensesControllerRetryFailure,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../lib/http';
import { useAuth } from '../auth/AuthContext';

/** 失败出账有明确重试入口；刷新后仍可查看未处理项。 */
export default function BillingFailures() {
  const [open, setOpen] = useState(false);
  const [retryingRow, setRetryingRow] = useState<string | null>(null);
  const { message } = App.useApp();
  const { user } = useAuth();
  const permissions = user?.role?.permissions ?? [];
  const allowed = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
  const bills = useBillsControllerFailures({
    query: { enabled: allowed('bill:view') },
  });
  const expenses = useExpensesControllerFailures({
    query: { enabled: allowed('expense:view') },
  });
  const showError = useErrorMessage();
  const onSuccess = () => {
    message.success('重试已执行，请查看剩余失败项');
    void bills.refetch();
    void expenses.refetch();
  };
  const billRetry = useBillsControllerRetryFailure({
    mutation: {
      onSuccess,
      onError: showError,
      onSettled: () => setRetryingRow(null),
    },
  });
  const expenseRetry = useExpensesControllerRetryFailure({
    mutation: {
      onSuccess,
      onError: showError,
      onSettled: () => setRetryingRow(null),
    },
  });
  const rows = [...(bills.data?.data ?? []), ...(expenses.data?.data ?? [])];
  if (!rows.length) return null;
  return (
    <>
      <Alert
        type="error"
        showIcon
        title={`${rows.length} 项出账需要处理`}
        action={<Button onClick={() => setOpen(true)}>查看并重试</Button>}
      />
      <Drawer
        title="出账失败记录"
        open={open}
        onClose={() => setOpen(false)}
        width={800}
      >
        <Table
          rowKey="id"
          dataSource={rows}
          columns={[
            {
              title: '类型',
              dataIndex: 'side',
              render: (side: string) =>
                side === 'RECEIVABLE' ? '租客应收' : '房东应付',
            },
            { title: '目标编号', dataIndex: 'targetId' },
            { title: '出账截至', dataIndex: 'throughDate' },
            { title: '原因', dataIndex: 'error' },
            {
              title: '处理',
              render: (_, row) => {
                const rowKey = `${row.side}:${row.id}`;
                return (
                  <Space>
                    <Button
                      disabled={
                        !allowed(
                          row.side === 'RECEIVABLE'
                            ? 'bill:manage'
                            : 'expense:manage',
                        )
                      }
                      loading={retryingRow === rowKey}
                      onClick={() => {
                        setRetryingRow(rowKey);
                        if (row.side === 'RECEIVABLE')
                          billRetry.mutate({ id: row.id });
                        else expenseRetry.mutate({ id: row.id });
                      }}
                    >
                      重试
                    </Button>
                  </Space>
                );
              },
            },
          ]}
        />
      </Drawer>
    </>
  );
}
