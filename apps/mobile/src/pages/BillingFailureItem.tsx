import { Button, Toast } from 'antd-mobile';
import dashboardBillingStyles from './DashboardBillingFailures.module.css';
import layoutStyles from '../styles/layout.module.css';
import recordStyles from '../styles/record.module.css';
import {
  useBillsControllerRetryFailure,
  useExpensesControllerRetryFailure,
  type BillingAttempt,
} from '@rental-hub/api-client';
import {
  formatBillingFailureReason,
  formatDate,
  formatDateTime,
  getErrorMessage,
} from '../lib/format';

/** 展示单笔出账失败原因，并按业务类型执行幂等重试。 */
export default function BillingFailureItem({
  record,
  target,
  kind,
  canManage,
  onRetried,
}: {
  record: BillingAttempt;
  target: string;
  kind: 'RECEIVABLE' | 'PAYABLE';
  canManage: boolean;
  onRetried: () => Promise<void>;
}) {
  const refresh = async () => {
    await onRetried();
    Toast.show({ icon: 'success', content: '重试已执行，结果已刷新' });
  };
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };
  const billsRetry = useBillsControllerRetryFailure({
    mutation: { onSuccess: refresh, onError },
  });
  const expensesRetry = useExpensesControllerRetryFailure({
    mutation: { onSuccess: refresh, onError },
  });
  const retry = kind === 'RECEIVABLE' ? billsRetry : expensesRetry;

  return (
    <div className={recordStyles.recordRow}>
      <strong className={recordStyles.recordRowTitle}>
        {target} {record.targetId.slice(0, 8)}
      </strong>
      <p className={recordStyles.recordRowDescription}>
        出账截至 {formatDate(record.throughDate)}
      </p>
      <p
        className={`${recordStyles.recordRowDescription} ${dashboardBillingStyles.billingFailureReason}`}
      >
        <strong>失败原因：</strong>
        {formatBillingFailureReason(record.error)}
      </p>
      <p className={recordStyles.recordRowDescription}>
        失败时间 {formatDateTime(record.createdAt)}
      </p>
      {canManage && (
        <div className={layoutStyles.cardActions}>
          <Button
            size="small"
            color="primary"
            fill="outline"
            loading={retry.isPending}
            disabled={retry.isPending}
            onClick={() => retry.mutate({ id: record.id })}
          >
            重试出账
          </Button>
        </div>
      )}
    </div>
  );
}
