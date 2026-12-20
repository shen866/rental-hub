import { LoadingState, FieldPair } from '../../components/ui/Layout';
import { Overview } from '../../components/business/Overview';
import Drawer from '../../components/ui/Drawer';
import { Button, Info, ListRow } from '../../components/ui/Controls';
import {
  ApartmentCard,
  ApartmentSummary,
  QuickActions,
} from '../../components/business/Cards';
import Tasks from './Tasks';
import { useContext, useState } from 'react';
import { Entry } from '../../auth/entry';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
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

  const go = (to: string) => () => {
    void navigate(to);
  };
  const tasks = () => show('tasks');
  const selected = data.apartments.find((a) => a.apartmentId === task);
  const vacant = '/rooms?view=list&tone=vacant';
  const metrics = [
    {
      label: '空置房间',
      value: data.vacant + ' 间',
      count: data.roomScopeCount,
      onClick: go(vacant),
    },
    {
      label: '待收金额',
      value: money(data.collectibleAmount).replace(/\.00$/, ''),
      count: data.billScopeCount,
      onClick: go('/bills'),
    },
    {
      label: '近期到期',
      value: data.expiring + ' 份',
      count: data.leaseScopeCount,
      onClick: go('/leases?view=EXPIRING'),
    },
  ].map((m) => ({
    ...m,
    value: m.count ? m.value : '—',
    coverage: !m.count
      ? '暂无可用数据'
      : m.count < data.scopeCount
        ? '覆盖 ' + m.count + ' 栋'
        : undefined,
  }));
  const todo = (
    <>
      <ListRow
        icon="ExclamationCircle"
        title="出账异常"
        description="检查并重试"
        onClick={go('/meters')}
      />
      <ListRow
        icon="Meter"
        title="水电抄表"
        description="待录入读数"
        onClick={go('/meters')}
      />
      <ListRow
        icon="Visit"
        title="带看安排"
        description="待跟进"
        onClick={go('/recruit?view=visits')}
      />
      <ListRow
        icon="Bill"
        title="账单收款"
        description={
          data.billScopeCount && data.collectibleCount !== undefined
            ? data.collectibleCount + ' 笔待收'
            : undefined
        }
        tail={metrics[1].value}
        onClick={go('/bills')}
      />
      <ListRow
        icon="Wrench"
        title="工单处理"
        description="维修与跟进"
        onClick={go('/orders')}
      />
      <ListRow
        icon="Receipt"
        title="退房结算"
        description="计划退房"
        tail={
          data.leaseScopeCount && data.plannedCheckouts !== undefined
            ? data.plannedCheckouts + ' 项'
            : '—'
        }
        onClick={go('/leases?view=CHECKOUT')}
      />
      <ListRow
        icon="Book"
        title="意向签约"
        description="已预订待签约"
        onClick={go('/recruit?view=bookings')}
      />
    </>
  );
  return (
    <>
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
      <div className="dash">
        <Overview date={data.businessDay} metrics={metrics} onTasks={tasks} />
        <QuickActions
          items={[
            {
              icon: 'Charge',
              label: '登记收款',
              count: data.billScopeCount ? data.collectibleCount : undefined,
              onClick: go('/bills'),
            },
            {
              icon: 'Sign',
              label: '创建租约',
              onClick: go('/recruit?view=sign'),
            },
            { icon: 'Meter', label: '水电抄表', onClick: go('/meters') },
            { icon: 'Tasks', label: '工单与退房', onClick: tasks },
          ]}
        />
        <div style={{ minWidth: 0 }}>
          <div className="heading" style={{ marginTop: 0 }}>
            <div className="flex">
              <h2>公寓</h2>
              <span className="summary">
                {data.apartments.length} 栋
                {data.roomScopeCount === data.apartments.length
                  ? ' · ' + data.rooms + ' 间 · ' + data.vacant + ' 空'
                  : ''}
              </span>
            </div>
            <div className="actions">
              <Button variant="link" onClick={() => open('groups')}>
                管理组合
              </Button>
              <Button icon="Add" onClick={() => open('create')}>
                新建公寓
              </Button>
            </div>
          </div>
          {(rooms.error || rooms.last?.partial) && (
            <Notice message="房态加载不完整" retry={refresh} />
          )}
          <div className="apartments">
            {data.apartments.map((a) => {
              const items = rooms.byApartment.get(a.apartmentId);
              const add =
                a.rooms === 0 &&
                scope.apartments.some(
                  (m) =>
                    m.apartmentId === a.apartmentId &&
                    m.permissions.some((p) => p === '*' || p === 'room:manage'),
                );
              return (
                <ApartmentCard
                  key={a.apartmentId}
                  title={label(a.apartmentId, a.apartmentName)}
                  occupied={
                    items && items.length === a.rooms && !rooms.last?.partial
                      ? items.filter((r) => r.days[0]?.occupancy === 'OCCUPIED')
                          .length
                      : undefined
                  }
                  total={a.rooms}
                  vacant={a.vacant}
                  status={a.rooms === 0 ? '待建房' : undefined}
                  onOpen={() => show(a.apartmentId)}
                  preview={items && <RoomMatrix rooms={items} />}
                  onRooms={
                    items
                      ? go('/rooms#apt-' + a.apartmentId)
                      : add
                        ? go('/rooms?view=new&apt=' + a.apartmentId)
                        : undefined
                  }
                />
              );
            })}
          </div>
          {rooms.loading && !rooms.error && (
            <small role="status">正在加载房态…</small>
          )}
        </div>
        <div className="aside">
          <div className="card panel">
            <h2>待办事务</h2>
            {todo}
          </div>
          <div className="card panel">
            <h2>房源</h2>
            <ListRow
              icon="Grid"
              title="房间速览"
              description={
                data.roomScopeCount
                  ? data.rooms -
                    data.vacant +
                    ' 间在租 · ' +
                    data.vacant +
                    ' 间空置'
                  : undefined
              }
              onClick={go('/rooms')}
            />
            <ListRow
              icon="Calendar"
              title="房源日历"
              description="查看历史与未来房态"
              onClick={go('/rooms?view=calendar')}
            />
          </div>
        </div>
      </div>
      {task === 'tasks' && (
        <Drawer title="待办事务" onClose={() => show('')}>
          <div>
            {todo}
            <ListRow
              title="应付与支出"
              icon="Outgo"
              onClick={go('/expenses')}
            />
            <ListRow
              title="经营月报"
              icon="Histogram"
              onClick={go('/ledger')}
            />
          </div>
        </Drawer>
      )}
      {selected && (
        <Drawer
          title={label(task, selected.apartmentName)}
          onClose={() => show('')}
          grouped
        >
          {selected.rooms !== undefined && selected.vacant !== undefined && (
            <ApartmentSummary
              place={selected.apartmentName}
              total={selected.rooms}
              vacant={selected.vacant}
            />
          )}
          {selected.collectibleAmount !== undefined && (
            <Info label="待收">{money(selected.collectibleAmount)}</Info>
          )}
          {selected.expiring !== undefined && (
            <Info label="近期到期">{selected.expiring} 份</Info>
          )}
          {scope.apartments.some((m) => m.apartmentId === task) && (
            <Tasks id={task} />
          )}
        </Drawer>
      )}
    </>
  );
}
