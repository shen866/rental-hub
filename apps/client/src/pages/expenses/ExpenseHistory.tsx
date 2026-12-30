import { Empty, LoadingState } from '../../components/ui';
import { expensesControllerHistory } from '@rental-hub/api-client';
import { businessDay } from '../../lib/today';
import { useRead } from '../../auth/useRead';
import { Notice } from '../../components/business';

export function ExpenseHistory({ id, item }: { id: string; item: string }) {
  const history = useRead(id, ['expenseLog', item], (r) =>
    expensesControllerHistory(item, r),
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
      {history.data.map((h) => (
        <p key={h.id}>
          {businessDay(h.createdAt)} · {h.action} · {h.reason}
        </p>
      ))}
      {history.data.length === 0 && <Empty>暂无变更记录</Empty>}
    </>
  );
}
