import { List } from 'antd-mobile';
import { useExpensesControllerHistory } from '@rental-hub/api-client';
import { ListState } from '../../components/UI';
import { date } from '../../lib/format';

/** 展示手工支出的服务端调整与作废历史。 */
export default function ExpenseHistory({ expenseId }: { expenseId: string }) {
  const query = useExpensesControllerHistory(expenseId);
  const items = query.data?.data ?? [];
  return (
    <section>
      <h2>变更历史</h2>
      <ListState
        loading={query.isLoading}
        error={query.error}
        empty={!items.length}
        onRetry={() => void query.refetch()}
      />
      <List>
        {items.map((item) => (
          <List.Item
            key={item.id}
            description={`${item.action} · ${item.reason} · ${date(item.createdAt)}`}
          >
            {JSON.stringify(item.after ?? item.before ?? {})}
          </List.Item>
        ))}
      </List>
    </section>
  );
}
