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
          <div className="record-row" key={item.id}>
            <div className="record-heading">
              <strong className="record-title">
                {item.action === 'DIFFERENCE_CREATED'
                  ? '开具差额单'
                  : item.action}
              </strong>
              <time className="meta-text mt-1">
                {formatDateTime(item.createdAt)}
              </time>
            </div>
            <p className="meta-text mt-1">{item.reason}</p>
          </div>
        ))}
      </div>
    </AsyncContent>
  );
}
