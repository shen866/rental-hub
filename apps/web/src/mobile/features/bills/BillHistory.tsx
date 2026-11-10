import { List } from 'antd-mobile';
import { useBillsControllerHistory } from '@rental-hub/api-client';
import { ListState } from '../../components/UI';
import { date } from '../../lib/format';

/** 展示服务端账单审计历史，不覆盖原始操作记录。 */
export default function BillHistory({ billId }: { billId: string }) {
  const query = useBillsControllerHistory(billId);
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
