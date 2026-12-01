import { useEffect, useState } from 'react';
import { Alert, App, Button, Drawer, Space } from 'antd';
import { useNavigate } from 'react-router-dom';
import {
  useBillsControllerFailures,
  useBillsControllerRetryFailure,
  useExpensesControllerFailures,
  useExpensesControllerRetryFailure,
  type BillingAttempt,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';
import { useAuth } from '../../auth/AuthContext';
import ResizableTable from '../../components/ResizableTable';

/** 出账失败方向：RECEIVABLE=租客账单（归属账单·收款页），PAYABLE=房东应付（归属应付·付款页） */
export type BillingFailureSide = 'RECEIVABLE' | 'PAYABLE';

/** 重试权限：账单失败需 bill:manage，应付失败需 expense:manage */
function useCanRetry(side: BillingFailureSide) {
  const { user } = useAuth();
  const permissions = user?.role?.permissions ?? [];
  const allowed = (permission: string) =>
    permissions.includes('*') || permissions.includes(permission);
  return allowed(side === 'RECEIVABLE' ? 'bill:manage' : 'expense:manage');
}

/**
 * 出账失败横幅 + 重试抽屉：挂在失败方向的归属页（账单失败→账单·收款页，应付失败→应付·付款页），
 * 重试操作只在这两个页面执行；工作台只展示数量告警并深链跳转到这里。
 */
export function BillingFailuresBanner({
  side,
  autoOpen = false,
}: {
  side: BillingFailureSide;
  /** 深链（?failures=1）进入时自动展开抽屉 */
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(autoOpen);
  const [retryingRow, setRetryingRow] = useState<string | null>(null);
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const canRetry = useCanRetry(side);
  const isBillSide = side === 'RECEIVABLE';

  const billsQuery = useBillsControllerFailures({
    query: { enabled: isBillSide },
  });
  const expensesFailuresQuery = useExpensesControllerFailures({
    query: { enabled: !isBillSide },
  });
  const rows: BillingAttempt[] = isBillSide
    ? (billsQuery.data?.data ?? [])
    : (expensesFailuresQuery.data?.data ?? []);

  const onRetrySuccess = () => {
    message.success('重试已执行，请查看剩余失败项');
    void billsQuery.refetch();
    void expensesFailuresQuery.refetch();
  };
  // 两个 mutation 都无条件调用（hook 顺序稳定），按 side 决定实际使用的那个
  const billRetry = useBillsControllerRetryFailure({
    mutation: {
      onSuccess: onRetrySuccess,
      onError: showError,
      onSettled: () => setRetryingRow(null),
    },
  });
  const expenseRetry = useExpensesControllerRetryFailure({
    mutation: {
      onSuccess: onRetrySuccess,
      onError: showError,
      onSettled: () => setRetryingRow(null),
    },
  });
  const retryMutation = isBillSide ? billRetry : expenseRetry;

  // 深链参数晚于首帧到达（父级在挂载后消费 URL），同步展开抽屉
  useEffect(() => {
    if (autoOpen) setOpen(true);
  }, [autoOpen]);

  if (!rows.length) return null;
  return (
    <>
      <Alert
        type="error"
        showIcon
        title={
          isBillSide
            ? `${rows.length} 张账单出账失败`
            : `${rows.length} 笔应付出账失败`
        }
        action={<Button onClick={() => setOpen(true)}>查看并重试</Button>}
      />
      <Drawer
        title={isBillSide ? '账单出账失败记录' : '应付出账失败记录'}
        open={open}
        onClose={() => setOpen(false)}
        width={760}
      >
        <ResizableTable
          rowKey="id"
          dataSource={rows}
          scroll={{ x: 'max-content' }}
          columns={[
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
              width: 280,
              minWidth: 180,
              ellipsis: true,
            },
            {
              title: '处理',
              width: 90,
              minWidth: 90,
              render: (_, row) => (
                <Space>
                  <Button
                    disabled={!canRetry}
                    loading={retryingRow === `${row.side}:${row.id}`}
                    onClick={() => {
                      setRetryingRow(`${row.side}:${row.id}`);
                      retryMutation.mutate({ id: row.id });
                    }}
                  >
                    重试
                  </Button>
                </Space>
              ),
            },
          ]}
        />
      </Drawer>
    </>
  );
}

/** 工作台只读告警：仅展示两类出账失败的数量，点击深链到归属页处理（重试不在工作台执行） */
export function BillingFailureAlerts() {
  const navigate = useNavigate();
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
  const billCount = bills.data?.data?.length ?? 0;
  const expenseCount = expenses.data?.data?.length ?? 0;
  if (!billCount && !expenseCount) return null;
  return (
    <Space direction="vertical" style={{ width: '100%', marginBottom: 16 }}>
      {billCount > 0 && (
        <Alert
          type="error"
          showIcon
          title={`${billCount} 张账单出账失败`}
          action={
            <Button onClick={() => void navigate('/bills?failures=1')}>
              去账单页处理
            </Button>
          }
        />
      )}
      {expenseCount > 0 && (
        <Alert
          type="error"
          showIcon
          title={`${expenseCount} 笔应付出账失败`}
          action={
            <Button onClick={() => void navigate('/expenses?failures=1')}>
              去应付页处理
            </Button>
          }
        />
      )}
    </Space>
  );
}
