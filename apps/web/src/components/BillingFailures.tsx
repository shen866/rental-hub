import { useState } from 'react';
import { Alert, App, Button, Drawer, Space } from 'antd';
import {
  useBillsControllerFailures,
  useBillsControllerRetryFailure,
  useExpensesControllerFailures,
  useExpensesControllerRetryFailure,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../lib/http';
import { useAuth } from '../auth/AuthContext';
import ResizableTable from './ResizableTable';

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
        <ResizableTable
          rowKey="id"
          dataSource={rows}
          scroll={{ x: 'max-content' }}
          columns={[
            {
              title: '类型',
              dataIndex: 'side',
              width: 100,
              minWidth: 90,
              render: (side: string) =>
                side === 'RECEIVABLE' ? '租客应收' : '房东应付',
            },
            {
              title: '目标编号',
              dataIndex: 'targetId',
              width: 160,
              minWidth: 140,
              ellipsis: true,
            },
            {
              title: '出账截至',
              dataIndex: 'throughDate',
              width: 120,
              minWidth: 100,
            },
            {
              title: '原因',
              dataIndex: 'error',
              width: 240,
              minWidth: 160,
              ellipsis: true,
            },
            {
              title: '处理',
              width: 90,
              minWidth: 90,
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
