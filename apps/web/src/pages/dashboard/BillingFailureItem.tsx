import { Toast } from 'antd-mobile';
import {
  useBillsControllerRetryFailure,
  useExpensesControllerRetryFailure,
  type BillingAttempt,
} from '@rental-hub/api-client';
import ActionCard from '../../components/ActionCard';
import {
  formatBillingFailureReason,
  formatDate,
  formatDateTime,
  getErrorMessage,
} from '../../lib/format';

/** 展示单笔出账失败原因，并从操作菜单执行幂等重试。 */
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
    <ActionCard
      aria-label={`${target} ${record.targetId.slice(0, 8)} 出账失败的操作`}
      className="[--adm-card-padding-inline:0]"
      actions={
        canManage
          ? [
              {
                key: 'retry',
                text: retry.isPending ? '重试中' : '重试出账',
                disabled: retry.isPending,
                onClick: () => {
                  if (!retry.isPending) retry.mutate({ id: record.id });
                },
              },
            ]
          : []
      }
    >
      <div className="min-h-12">
        <strong className="record-title">
          {target} {record.targetId.slice(0, 8)}
        </strong>
        <p className="meta-text mt-1">
          出账截至 {formatDate(record.throughDate)}
        </p>
        <p className="meta-text mt-1 [color:var(--adm-color-danger)]">
          <strong>失败原因：</strong>
          {formatBillingFailureReason(record.error)}
        </p>
        <p className="meta-text mt-1">
          失败时间 {formatDateTime(record.createdAt)}
        </p>
      </div>
    </ActionCard>
  );
}
