import { Link } from 'react-router-dom';
import { remindersControllerList } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { useRead } from '../operations/forms';
import Notice from '../../components/ui/Notice';

/** 展开单栋后再读取授权提醒，避免大组合全量拉取业务资料。 */
export default function Tasks({ id }: { id: string }) {
  const { can } = useScope();
  const query = useRead(id, ['reminders'], remindersControllerList);
  if (query.error)
    return <Notice error={query.error} retry={() => void query.refetch()} />;
  if (!query.data) return <small>查询待办中…</small>;
  return (
    <div className="stack">
      {!query.data.length && <small>暂无提醒</small>}
      {query.data.map((t) => (
        <Link
          key={t.id}
          to={
            {
              FIRST_PAYMENT: '/bills?apt=' + id,
              OVERDUE: '/bills?apt=' + id,
              LEASE_EXPIRING: '/leases?view=EXPIRING&apt=' + id,
              MASTER_EXPIRING: '/contracts?apt=' + id,
              LONG_VACANCY: '/rooms?apt=' + id,
              METER_READING: '/meters?apt=' + id,
              CHECKOUT_PENDING: '/leases?view=CHECKOUT&apt=' + id,
            }[t.type]
          }
        >
          {t.title} · {t.description} ›
        </Link>
      ))}
      {can(id, 'work_order:view') && (
        <Link to={'/orders?apt=' + id}>待处理工单 ›</Link>
      )}
      {can(id, 'expense:view') && (
        <Link to={'/expenses?apt=' + id}>应付计划 ›</Link>
      )}
    </div>
  );
}
