import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import Notice from '../../components/Notice';
import { money } from '../../lib/money';
import RoomMatrix from '../rooms/RoomMatrix';
import { useRooms } from '../rooms/useRooms';

/** 金额及数量按各自覆盖范围展示，缺失指标不填零。 */
export default function DashboardPage() {
  const { scope, selection, refresh, label } = useScope();
  const summary = useQuery({
    queryKey: [...scope.queryKey, 'summary'],
    queryFn: async ({ signal }) =>
      (await scope.workspace.summary({}, signal)).data,
  });
  const rooms = useRooms();
  if (summary.error) return <Notice error={summary.error} retry={refresh} />;
  const data = summary.data;
  if (!data) return <Notice message="正在加载工作台…" />;
  if (!data.scopeCount)
    return (
      <Notice
        message={
          selection.type === 'GROUP'
            ? '当前组合为空或没有可查看的公寓'
            : '暂无可查看的公寓，请确认成员权限'
        }
      />
    );
  const metrics = [
    {
      name: '空置房间',
      value: data.vacant + ' 间',
      count: data.roomScopeCount,
    },
    {
      name: '待收金额',
      value: money(data.collectibleAmount),
      count: data.billScopeCount,
    },
    {
      name: '近期到期',
      value: data.expiring + ' 份',
      count: data.leaseScopeCount,
    },
  ];
  return (
    <div className="stack">
      {data.partial && (
        <Notice
          message={
            '有 ' +
            data.failedApartmentIds.length +
            ' 栋读取失败，以下仅统计已加载公寓'
          }
          retry={refresh}
        />
      )}
      <section className="hero">
        <div className="line">
          <h2>今日待办</h2>
          <time>{data.businessDay}</time>
        </div>
        <div className="metrics">
          {metrics.map((m) => (
            <div key={m.name}>
              {m.name}
              <strong>{m.count ? m.value : '—'}</strong>
              {m.count < data.scopeCount && (
                <small>
                  {m.count ? '覆盖 ' + m.count + ' 栋' : '暂无可用数据'}
                </small>
              )}
            </div>
          ))}
        </div>
      </section>
      <div className="line">
        <h2>公寓 · {data.apartments.length} 栋</h2>
        <Link to="/rooms">房间速览 ›</Link>
      </div>
      {(rooms.error || rooms.last?.partial) && (
        <Notice message="房态加载不完整" retry={refresh} />
      )}
      <div className="cards">
        {data.apartments.map((a) => {
          const items = rooms.byApartment.get(a.apartmentId);
          return (
            <article key={a.apartmentId} className="card line">
              <div>
                <h3>{label(a.apartmentId, a.apartmentName)}</h3>
                {a.rooms !== undefined && (
                  <p>
                    {a.rooms} 间 · 空置 {a.vacant}
                  </p>
                )}
                {a.collectibleAmount !== undefined && (
                  <p>
                    待收 <b>{money(a.collectibleAmount)}</b>
                  </p>
                )}
                {a.expiring !== undefined && <p>近期到期 {a.expiring} 份</p>}
              </div>
              {items && (
                <Link
                  className="preview"
                  to={'/rooms#apt-' + a.apartmentId}
                  aria-label={'查看' + a.apartmentName + '房间速览'}
                >
                  <RoomMatrix rooms={items} />
                </Link>
              )}
            </article>
          );
        })}
      </div>
      {rooms.loading && !rooms.error && (
        <small role="status">正在加载房态…</small>
      )}
    </div>
  );
}
