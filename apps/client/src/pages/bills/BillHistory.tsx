import { Empty, LoadingState } from '../../components/ui';
import { billsControllerHistory } from '@rental-hub/api-client';
import { businessDay } from '../../lib/today';
import { useRead } from '../../auth/useRead';
import { Notice } from '../../components/business';

export function BillHistory({ id, item }: { id: string; item: string }) {
  const history = useRead(id, ['billLog', item], (r) =>
    billsControllerHistory(item, r),
  );
  if (history.error)
    return (
      <Notice
        error={history.error}
        busy={history.isFetching}
        retry={() => void history.refetch()}
      />
    );
  if (!history.data) return <LoadingState>正在读取变更记录…</LoadingState>;
  return (
    <>
      {history.data.length === 0 && <Empty>暂无变更记录</Empty>}
      {history.data.map((a) => (
        <small key={a.id}>
          {businessDay(a.createdAt)} ·{' '}
          {a.action === 'RESTORE'
            ? '恢复账单'
            : a.action === 'WRITE_OFF'
              ? '核销尾款'
              : a.action}{' '}
          · {a.reason}
        </small>
      ))}
    </>
  );
}
