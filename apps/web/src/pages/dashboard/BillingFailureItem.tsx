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
      className="scope-record-swipe-record [border-top:1px_solid_var(--line)] [-webkit-user-select:none] select-none first:border-t-0"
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
      <div className="min-h-12 py-4 px-0 [.scope-record-swipe-record:first-child_&]:pt-0 [.scope-record-swipe-record:last-child_&]:pb-0">
        <strong className="text-ui-body leading-ui-body font-semibold">
          {target} {record.targetId.slice(0, 8)}
        </strong>
        <p className="text-muted text-ui-meta leading-ui-body mt-1">
          出账截至 {formatDate(record.throughDate)}
        </p>
        <p className="text-muted text-ui-meta leading-ui-body mt-1 [color:var(--adm-color-danger)]">
          <strong>失败原因：</strong>
          {formatBillingFailureReason(record.error)}
        </p>
        <p className="text-muted text-ui-meta leading-ui-body mt-1">
          失败时间 {formatDateTime(record.createdAt)}
        </p>
      </div>
    </RecordActions>
  );
}
