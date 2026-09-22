import { Alert, Button, Space } from 'antd';
import { useNavigate } from 'react-router-dom';
import {
  useBillsControllerFailures,
  useExpensesControllerFailures,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';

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
