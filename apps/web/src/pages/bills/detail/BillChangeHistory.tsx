import type { BillAudit } from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import { formatDateTime } from '../../../lib/format';
import recordStyles from '../../../styles/record.module.css';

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
      <div className={recordStyles.recordList}>
        {(history.data ?? []).map((item) => (
          <div className={recordStyles.recordRow} key={item.id}>
            <div className={recordStyles.recordRowMain}>
              <strong className={recordStyles.recordRowTitle}>
                {item.action === 'DIFFERENCE_CREATED'
                  ? '开具差额单'
                  : item.action}
              </strong>
              <time className={recordStyles.recordRowDescription}>
                {formatDateTime(item.createdAt)}
              </time>
            </div>
            <p className={recordStyles.recordRowDescription}>{item.reason}</p>
          </div>
        ))}
      </div>
    </AsyncContent>
  );
}
