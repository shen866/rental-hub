import BillsPage from '../bills/BillsPage';
import { MeterPicker } from '../meter-readings/MeterPicker';
import { FailureList } from '../meter-readings/FailureList';
import WorkOrders from '../work-orders/WorkOrders';
import RecruitPage from '../leases/RecruitPage';
import { Welcome } from './Welcome';
import { useTaskCounts } from './useTaskCounts';
import { ApartmentPanel } from '../rooms/ApartmentPanel';
import { useQuery } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Entry } from '../../auth/entry';
import { useScope } from '../../auth/useScope';
import { MiniMatrix, Notice } from '../../components/business';
import {
  Grid,
  Button,
  Card,
  Drawer,
  Info,
  ListRow,
  LoadingState,
  StickyGroup,
} from '../../components/ui';
import { money } from '../../lib/money';
import { status } from '../rooms/status';
import { useRooms } from '../rooms/useRooms';
import { ApartmentCard } from './ApartmentCard';
import { ApartmentGrid } from './ApartmentGrid';
import { ApartmentHeading } from './ApartmentHeading';
import { QuickActions } from './QuickActions';
import { DashboardAside } from './DashboardAside';
import { DashboardLayout } from './DashboardLayout';
import { DashboardPanel } from './DashboardPanel';
import { Overview } from './Overview';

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
  // 同一租约可能同时到期和预约退房，使用名单的去重总数。
  const urgent = useQuery({
    queryKey: [...scope.queryKey, 'urgent-count'],
    enabled: !!summary.data?.leaseScopeCount,
    queryFn: async ({ signal }) => {
      const { data } = await scope.workspace.leases(
        { view: 'URGENT', limit: 1, requireComplete: true },
        signal,
      );
      return { total: data.total, count: data.scopeCount };
    },
  });
  const rooms = useRooms();
  const { count, failed, failureCount, incompleteFailures } = useTaskCounts();
  if (summary.error) return <Notice error={summary.error} retry={refresh} />;
  const data = summary.data;
  if (!data) return <LoadingState>正在加载工作台…</LoadingState>;
  if (!data.scopeCount) return <Welcome group={selection.type === 'GROUP'} />;
  const orders = count('orders');
  const combined =
    orders == null ? undefined : orders + (data.plannedCheckouts ?? 0);
  const tail = (key: Parameters<typeof count>[0], unit: string) =>
    count(key) == null ? '—' : count(key) + unit;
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
      value: urgent.data && !urgent.error ? urgent.data.total + ' 份' : '—',
      count: urgent.data?.count ?? data.leaseScopeCount,
      onClick: go('/leases?view=URGENT'),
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
        icon="Meter"
        title="水电抄表"
        tail={tail('meters', ' 间')}
        description="待录入读数"
        onClick={() => show('read')}
      />
      <ListRow
        icon="Visit"
        title="带看安排"
        tail={tail('visits', ' 项')}
        description="待跟进"
        onClick={() => show('visits')}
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
        tail={tail('orders', ' 项')}
        description="维修与跟进"
        onClick={() => show('orders')}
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
        tail={tail('bookings', ' 笔')}
        description="已预订待签约"
        onClick={() => show('bookings')}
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
      {urgent.error && (
        <Notice
          error={urgent.error}
          message="近期到期数量读取失败"
          busy={urgent.isFetching}
          retry={() => void urgent.refetch()}
        />
      )}
      {failed && <Notice message="部分待办数量读取失败" retry={refresh} />}
      {failureCount > 0 && (
        <Card role="status" className="tw:mb-md">
          <ListRow
            icon="ExclamationCircle"
            title="出账异常"
            tail={(incompleteFailures ? '至少 ' : '') + failureCount + ' 笔'}
            description="检查并重试"
            onClick={() => show('failures')}
          />
        </Card>
      )}
      <DashboardLayout>
        <Overview date={data.businessDay} metrics={metrics} onTasks={tasks} />
        <QuickActions
          items={[
            {
              id: 'Charge',
              icon: 'Charge',
              label: '登记收款',
              count: data.billScopeCount ? data.collectibleCount : undefined,
              onClick: () => show('collect'),
            },
            {
              id: 'Sign',
              icon: 'Sign',
              label: '创建租约',
              count: count('bookings'),
              onClick: () => show('sign'),
            },
            {
              id: 'Meter',
              icon: 'Meter',
              label: '水电抄表',
              count: count('meters'),
              onClick: () => show('read'),
            },
            {
              id: 'Tasks',
              icon: 'Tasks',
              label: '工单与退房',
              count: combined,
              onClick: tasks,
            },
          ]}
        />
        <div className="tw:min-w-0 tw:desktop:[grid-column:1] tw:desktop:[grid-row:2]">
          <StickyGroup
            headingClassName="tw:z-4 tw:mb-2.5 tw:max-desktop:mb-1.75 tw:max-desktop:mt-2.25"
            header={
              <ApartmentHeading
                actions={{
                  manage: () => void navigate('/apartment-groups'),
                  create: () => open('create'),
                }}
              >
                {data.apartments.length} 栋
                {data.roomScopeCount === data.apartments.length
                  ? ' · ' + data.rooms + ' 间 · ' + data.vacant + ' 空'
                  : ''}
              </ApartmentHeading>
            }
          >
            {(rooms.error || rooms.last?.partial) && (
              <Notice message="房态加载不完整" retry={refresh} />
            )}
            <ApartmentGrid>
              {data.apartments.map((a) => {
                const items = rooms.byApartment.get(a.apartmentId);
                const add =
                  a.status !== 'CLOSED' &&
                  a.rooms === 0 &&
                  scope.apartments.some(
                    (m) =>
                      m.apartmentId === a.apartmentId &&
                      m.permissions.some(
                        (p) => p === '*' || p === 'room:manage',
                      ),
                  );
                return (
                  <ApartmentCard
                    key={a.apartmentId}
                    title={label(a.apartmentId, a.apartmentName)}
                    address={a.address}
                    occupied={a.occupiedRooms}
                    total={a.rooms}
                    vacant={a.vacant}
                    status={
                      a.status === 'CLOSED'
                        ? '已退出'
                        : a.rooms === 0
                          ? '待建房'
                          : a.status === 'PREPARING'
                            ? '筹备中'
                            : a.status === 'OPERATING'
                              ? '在营'
                              : undefined
                    }
                    onOpen={() => show(a.apartmentId)}
                    preview={
                      items && (
                        <MiniMatrix
                          units={items.map((r) => ({
                            id: r.roomId,
                            no: r.roomNo,
                            floor: r.floor,
                            tone: status(r.days[0]),
                          }))}
                        />
                      )
                    }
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
            </ApartmentGrid>
          </StickyGroup>
          {rooms.loading && !rooms.error && (
            <small role="status">正在加载房态…</small>
          )}
        </div>
        <DashboardAside>
          <DashboardPanel>
            <h2>待办事务</h2>
            {todo}
          </DashboardPanel>
          <DashboardPanel>
            <h2>房源</h2>
            <ListRow
              icon="Grid"
              title="房间速览"
              description={
                data.roomScopeCount
                  ? data.occupiedRooms + ' 间在租 · ' + data.vacant + ' 间空置'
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
          </DashboardPanel>
        </DashboardAside>
      </DashboardLayout>
      {task === 'collect' && <BillsPage quick={() => show('')} />}
      {task === 'read' && <MeterPicker close={() => show('')} />}
      {task === 'orders' && (
        <Drawer title="工单处理" onClose={() => show('')}>
          <WorkOrders compact />
        </Drawer>
      )}
      {task === 'failures' && (
        <Drawer title="出账异常" onClose={() => show('')}>
          <FailureList />
        </Drawer>
      )}
      {task === 'tasks' && (
        <Drawer title="更多办理" grouped onClose={() => show('')}>
          <Grid columns={2}>
            <Button appearance="soft" onClick={() => show('orders')}>
              工单处理
            </Button>
            <Button appearance="soft" onClick={go('/recruit?view=reserve')}>
              新增预订
            </Button>
            <Button appearance="soft" onClick={go('/bills?view=charge')}>
              临时收费
            </Button>
            <Button appearance="soft" onClick={go('/expenses?item=new')}>
              登记支出
            </Button>
          </Grid>
          <h3>待办事务</h3>
          <Card>{todo}</Card>
        </Drawer>
      )}
      {(task === 'visits' || task === 'bookings' || task === 'sign') && (
        <RecruitPage
          task={{ view: task, back: tasks, close: () => show('') }}
        />
      )}
      {selected && (
        <ApartmentPanel
          id={task}
          name={label(task, selected.apartmentName)}
          rooms={rooms.byApartment.get(task) ?? []}
          summary={selected}
          manage={go('/rooms?view=manage&apt=' + task)}
          overview={go('/rooms?apt=' + task)}
          close={() => show('')}
        >
          {(selected.collectibleAmount !== undefined ||
            selected.expiring !== undefined) && (
            <div>
              {selected.collectibleAmount !== undefined && (
                <Info label="待收">{money(selected.collectibleAmount)}</Info>
              )}
              {selected.expiring !== undefined && (
                <Info label="30 天内到期">{selected.expiring} 份</Info>
              )}
            </div>
          )}
        </ApartmentPanel>
      )}
    </>
  );
}
