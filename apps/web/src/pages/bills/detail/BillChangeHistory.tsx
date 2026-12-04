import type { BillAudit } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { formatDateTime } from '../../../lib/format';

/** 展示账单变更历史及其加载、失败和空数据状态。 */
export default function BillChangeHistory({
  history,
}: {
  history: {
    data?: BillAudit[];
    isLoading: boolean;
    error: unknown;
    refetch: () => void;
  };
}) {
  return (
    <AsyncContent
      loading={history.isLoading}
      error={history.error}
      empty={!history.data?.length}
      onRetry={() => void history.refetch()}
    >
      <div className="flex flex-col gap-0">
        {(history.data ?? []).map((item) => (
          <div
            className="min-h-12 py-4 px-0 [border-top:1px_solid_var(--line)] first:border-t-0 first:pt-0"
            key={item.id}
          >
            <div className="flex items-start justify-between gap-3 [&>:first-child]:min-w-0">
              <strong className="text-ui-body leading-ui-body font-semibold">
                {item.action === 'DIFFERENCE_CREATED'
                  ? '开具差额单'
                  : item.action}
              </strong>
              <time className="text-muted text-ui-meta leading-ui-body mt-1">
                {formatDateTime(item.createdAt)}
              </time>
            </div>
            <p className="text-muted text-ui-meta leading-ui-body mt-1">
              {item.reason}
            </p>
          </div>
        ))}
      </div>
    </AsyncContent>
  );
}
