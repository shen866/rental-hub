import { Overview } from '../../components/business/Overview';
import { LoadingState, FieldPair, CardGrid } from '../../components/ui/Layout';
import { Button } from '../../components/ui/Controls';
import { useContext, useState } from 'react';
import { QuickActions, ApartmentCard } from '../../components/business/Cards';
import Tasks from './Tasks';
import { Entry } from '../../auth/entry';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import Notice from '../../components/ui/Notice';
import { money } from '../../lib/money';
import RoomMatrix from '../rooms/RoomMatrix';
import { useRooms } from '../rooms/useRooms';

/** 金额及数量按各自覆盖范围展示，缺失指标不填零。 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const [task, show] = useState('');
  const open = useContext(Entry);
  const { scope, selection, refresh, label } = useScope();
  const summary = useQuery({
    queryKey: [...scope.queryKey, 'summary'],
    queryFn: async ({ signal }) =>
      (await scope.workspace.summary({}, signal)).data,
  });
  const rooms = useRooms();
  if (summary.error) return <Notice error={summary.error} retry={refresh} />;
  const data = summary.data;
  if (!data) return <LoadingState>正在加载工作台…</LoadingState>;
  if (!data.scopeCount)
    return (
      <div className="stack">
        <Notice
          message={
            selection.type === 'GROUP'
              ? '当前组合为空或没有可查看的公寓'
              : '暂无可查看的公寓，请确认成员权限'
          }
        />
        <FieldPair>
          <Button onClick={() => open('create')}>新建公寓</Button>
          <Button variant="option" onClick={() => open('join')}>
            加入公寓
          </Button>
        </FieldPair>
      </div>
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
      <Overview
        date={data.businessDay}
        metrics={metrics.map((m, i) => ({
          label: m.name,
          value: m.count ? m.value : '—',
          coverage:
            m.count < data.scopeCount
              ? m.count
                ? '覆盖 ' + m.count + ' 栋'
                : '暂无可用数据'
              : undefined,
          onClick: m.count
            ? () =>
                void navigate(['/rooms', '/bills', '/leases?view=EXPIRING'][i])
            : undefined,
        }))}
      />
      <QuickActions
        items={[
          {
            icon: 'Meter',
            label: '抄表出账',
            onClick: () => void navigate('/meters'),
          },
          {
            icon: 'Wrench',
            label: '维修工单',
            onClick: () => void navigate('/orders'),
          },
          {
            icon: 'Outgo',
            label: '应付与支出',
            onClick: () => void navigate('/expenses'),
          },
          {
            icon: 'Histogram',
            label: '经营月报',
            onClick: () => void navigate('/ledger'),
          },
        ]}
      />
      <div className="line">
        {data.roomScopeCount > 0 && <Link to="/recruit">招租与带看 ›</Link>}
        {data.leaseScopeCount > 0 && (
          <Link to="/leases?view=EXPIRING">30 天内到期 ›</Link>
        )}
      </div>
      <div className="line">
        <h2>公寓 · {data.apartments.length} 栋</h2>
        <Link to="/rooms">房间速览 ›</Link>
      </div>
      {(rooms.error || rooms.last?.partial) && (
        <Notice message="房态加载不完整" retry={refresh} />
      )}
      <CardGrid>
        {data.apartments.map((a) => {
          const items = rooms.byApartment.get(a.apartmentId);
          return (
            <div key={a.apartmentId}>
              <ApartmentCard
                title={label(a.apartmentId, a.apartmentName)}
                address={[
                  a.collectibleAmount !== undefined
                    ? '待收 ' + money(a.collectibleAmount)
                    : '',
                  a.expiring !== undefined
                    ? '近期到期 ' + a.expiring + ' 份'
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                occupied={
                  items && items.length === a.rooms && !rooms.last?.partial
                    ? items.filter((r) => r.days[0]?.occupancy === 'OCCUPIED')
                        .length
                    : undefined
                }
                total={a.rooms}
                vacant={a.vacant}
                onOpen={() => show(task === a.apartmentId ? '' : a.apartmentId)}
                preview={items && <RoomMatrix rooms={items} />}
                onRooms={
                  items
                    ? () => void navigate('/rooms#apt-' + a.apartmentId)
                    : undefined
                }
              />
              {task === a.apartmentId && <Tasks id={a.apartmentId} />}
            </div>
          );
        })}
      </CardGrid>
      {rooms.loading && !rooms.error && (
        <small role="status">正在加载房态…</small>
      )}
    </div>
  );
}
