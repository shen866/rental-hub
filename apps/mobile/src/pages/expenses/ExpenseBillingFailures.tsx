import { Button, Toast } from 'antd-mobile';
import { useQueryClient } from '@tanstack/react-query';
import {
  useExpensesControllerFailures,
  useExpensesControllerRetryFailure,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { formatDate, getErrorMessage } from '../../lib/format';

export default function ExpenseBillingFailures({
  canManage,
}: {
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const failures = useExpensesControllerFailures();
  const retry = useExpensesControllerRetryFailure({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '已重新提交应付生成任务' });
        await queryClient.invalidateQueries();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const items = failures.data?.data ?? [];

  return (
    <Section
      title="应付生成失败记录"
      extra={<span className="metric-label">{items.length} 条</span>}
    >
      <AsyncContent
        loading={failures.isLoading}
        error={failures.error}
        empty={!items.length}
        onRetry={() => void failures.refetch()}
      >
        <div className="record-list">
          {items.map((item) => (
            <div className="record-row" key={item.id}>
              <div className="record-row-main">
                <span>
                  {formatDate(item.throughDate)} · 合同{' '}
                  {item.targetId.slice(0, 8)}
                </span>
                {canManage && (
                  <Button
                    size="small"
                    color="primary"
                    loading={retry.isPending && retry.variables?.id === item.id}
                    disabled={retry.isPending}
                    onClick={() => retry.mutate({ id: item.id })}
                  >
                    重试
                  </Button>
                )}
              </div>
              {item.error && (
                <div className="record-row-description">{item.error}</div>
              )}
              <div className="record-row-description">
                失败于 {formatDate(item.createdAt)}
              </div>
            </div>
          ))}
        </div>
      </AsyncContent>
    </Section>
  );
}
