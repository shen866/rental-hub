import { Toast } from 'antd-mobile';
import {
  useBillsControllerRetryFailure,
  useExpensesControllerRetryFailure,
  type BillingAttempt,
} from '@rental-hub/api-client';
import RecordActions from '../../components/RecordActions/RecordActions';
import {
  formatBillingFailureReason,
  formatDate,
  formatDateTime,
  getErrorMessage,
} from '../../lib/format';
import dashboardBillingStyles from './BillingFailureItem.module.css';
import recordStyles from '../../styles/record.module.css';

/** 展示单笔出账失败原因，并通过滑动操作执行幂等重试。 */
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
    <RecordActions
      className={recordStyles.swipeRecord}
      rightActions={
        canManage
          ? [
              {
                key: 'retry',
                text: retry.isPending ? '重试中' : '重试出账',
                color: 'primary',
                onClick: () => {
                  if (!retry.isPending) retry.mutate({ id: record.id });
                },
              },
            ]
          : []
      }
    >
      <div className={recordStyles.swipeRecordContent}>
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
      </div>
    </RecordActions>
  );
}
