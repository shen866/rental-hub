import { PaymentActions } from './Details';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { paymentsControllerList } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Notice from '../../components/Notice';
import { money } from '../../lib/money';
import { methods } from './MethodField';

/** 每次只读取选中公寓的实收及冲正流水。 */
export default function Receipts({ initialId }: { initialId?: string }) {
  const { scope, refresh } = useScope();
  const [id, setId] = useState(initialId ?? scope.apartments[0]?.apartmentId);
  const [selected, select] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [...scope.queryKey, id, 'payments', page],
    enabled: Boolean(id),
    queryFn: async ({ signal }) => {
      const target = await scope.enter(id);
      return (
        await paymentsControllerList(
          { page, pageSize: 20 },
          { ...target.request, signal },
        )
      ).data;
    },
  });
  if (!id) return <Notice message="暂无可查看的公寓" />;
  return (
    <>
      <label>
        所属公寓
        <select
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setPage(1);
          }}
        >
          {scope.apartments.map((a) => (
            <option key={a.apartmentId} value={a.apartmentId}>
              {a.name} · {a.apartmentId.slice(-6)}
            </option>
          ))}
        </select>
      </label>
      {query.error ? (
        <Notice error={query.error} retry={refresh} />
      ) : !query.data ? (
        '加载中…'
      ) : (
        <>
          {!query.data.total && <Notice message="暂无收款流水" />}
          {query.data.items.map((p) => (
            <article className="card" key={p.id}>
              <strong>
                {p.lease?.room?.roomNo} · {p.lease?.tenant?.name} ·{' '}
                {money(p.amount)}
              </strong>
              <p>
                {methods[p.method]} ·{' '}
                {new Date(p.paidAt).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                })}{' '}
                {p.reversedAt ? '已冲正' : ''}
              </p>
              <button
                aria-expanded={selected === p.id}
                onClick={() => select(selected === p.id ? '' : p.id)}
              >
                {selected === p.id ? '收起流水' : '查看收退详情'}
              </button>
              {selected === p.id && <PaymentActions id={id} row={p} />}
              <small>请求号 {p.requestId ?? '—'}</small>
            </article>
          ))}
          <div className="line">
            <button disabled={page === 1} onClick={() => setPage(page - 1)}>
              上一页
            </button>
            <button
              disabled={page * 20 >= query.data.total}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </button>
          </div>
        </>
      )}
    </>
  );
}
