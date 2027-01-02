import { visitsEnabled } from '../../features';
import BillsPage from '../bills/BillsPage';
import { MeterPicker } from '../meter-readings/MeterPicker';
import { FailureList } from '../meter-readings/FailureList';
import WorkOrders from '../work-orders/WorkOrders';
import RecruitPage from '../leases/RecruitPage';
import { quickAccess } from './quickAccess';
import { canCharge } from '../bills/ChargeFlow';
import { ReviewSummary } from './ReviewSummary';
import { useTaskCounts } from './useTaskCounts';
import { ApartmentDetail } from '../apartments/ApartmentDetail';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntry } from '../../auth/entry';
import { useScope } from '../../auth/useScope';
import { MiniMatrix, Notice } from '../../components/business';
import {
  Grid,
  Button,
  Card,
  Drawer,
  ListRow,
  StickyGroup,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { status } from '../rooms/status';
import { useRooms } from '../rooms/useRooms';
import { ApartmentCard } from './ApartmentCard';
import { ApartmentGrid } from './ApartmentGrid';
import { ApartmentHeading } from './ApartmentHeading';
import { QuickActions } from './QuickActions';
import { DashboardAside } from './DashboardAside';
import { DashboardLayout, DashboardMain } from './DashboardLayout';
import { DashboardSkeleton } from './DashboardSkeleton';
import { RoomSkeleton, Skeleton } from './Skeleton';
import { DashboardPanel } from './DashboardPanel';
import { Overview } from './Overview';

/** 金额及数量按各自覆盖范围展示，缺失指标不填零。 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const [task, show] = useState('');
  const open = useEntry();
  const { scope, refresh, label, can } = useScope();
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
  const { count, countsPending, failed, failureCount, incompleteFailures } =
    useTaskCounts();
  if (summary.error) return <Notice error={summary.error} retry={refresh} />;
  const data = summary.data;
  if (!data) return <DashboardSkeleton />;
  if (!data.scopeCount) return <ReviewSummary only />;
  const access = quickAccess(data.apartments, can);
  const orders = count('orders');
  const combined =
    access.orders && orders == null
      ? undefined
      : (orders ?? 0) + (data.plannedCheckouts ?? 0);
  const go = (to: string) => () => {
    void navigate(to);
  };
  const tasks = () => show('tasks');
  const selected = data.apartments.find((a) => a.apartmentId === task);
  const vacant = '/rooms?view=list&tone=vacant';
  // 房态和经营摘要分开读取，未收齐或口径不一致时不展示可出租数。
  const rentable =
    !rooms.error &&
    !rooms.loading &&
    rooms.last &&
    !rooms.last.partial &&
    !data.partial &&
    rooms.last.businessDay === data.businessDay &&
    rooms.last.scopeCount === data.roomScopeCount &&
    rooms.last.total === data.rooms &&
    rooms.last.vacant === data.vacant
      ? Array.from(rooms.byApartment.values()).reduce(
          (n, items) =>
            n + items.filter((r) => r.days[0]?.signing === 'DIRECT').length,
          0,
        )
      : undefined;
  const metrics = [
    {
      label: '空置房间',
      hint:
        rentable != null && data.roomScopeCount
          ? '可出租 ' + rentable + ' 间'
          : undefined,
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
      value: urgent.isPending ? (
        <Skeleton inverse className="tw:w-12 tw:h-5" />
      ) : urgent.data && !urgent.error ? (
        urgent.data.total + ' 份'
      ) : (
        '—'
      ),
      count: urgent.data?.count ?? data.leaseScopeCount,
      onClick: go('/leases?view=URGENT'),
    },
  ].map((m) => ({
    ...m,
    value: m.count ? m.value : '—',
    coverage: !m.count
      ? '无查看权限'
      : m.count < data.scopeCount
        ? '覆盖 ' + m.count + ' 栋'
        : undefined,
  }));
  const charge = scope.apartments.some(
    ({ apartmentId: id }) => can(id, 'bill:view') && canCharge(can, id),
  );
  const todo = [
    {
      id: 'meters',
      visible: access.bills,
      icon: 'Meter',
      title: '水电抄表',
      description: '已到抄表提醒期',
      amount: count('meters'),
      unit: ' 间',
      onClick: () => show('read'),
    },
    {
      id: 'visits',
      visible: visitsEnabled && count('visits') != null,
      icon: 'Visit',
      title: '带看安排',
      description: '待跟进',
      amount: count('visits'),
      unit: ' 项',
      onClick: () => show('visits'),
    },
    {
      id: 'bills',
      visible: access.bills,
      icon: 'Bill',
      title: access.collect ? '账单收款' : '查看账单',
      description:
        data.billScopeCount && data.collectibleCount != null
          ? data.collectibleCount +
            ' 笔待收' +
            (!access.collect
              ? ' · 只读'
              : access.count != null && access.count !== data.collectibleCount
                ? ' · 可登记 ' + access.count + ' 笔'
                : '')
          : undefined,
      amount: data.billScopeCount ? data.collectibleCount : undefined,
      unit: ' 笔',
      onClick: go('/bills'),
    },
    {
      id: 'orders',
      visible: access.orders,
      icon: 'Wrench',
      title: '工单处理',
      description: '维修与跟进',
      amount: orders,
      unit: ' 项',
      onClick: () => show('orders'),
    },
    {
      id: 'checkouts',
      visible: access.leases,
      icon: 'Receipt',
      title: '退房结算',
      description: '计划退房',
      amount: data.leaseScopeCount ? data.plannedCheckouts : undefined,
      unit: ' 项',
      onClick: go('/leases?view=CHECKOUT'),
    },
    {
      id: 'bookings',
      visible: access.prospects,
      icon: 'Book',
      title: '意向签约',
      description: '已预订待签约',
      amount: count('bookings'),
      unit: ' 笔',
      onClick: () => show('bookings'),
    },
  ] as const;
  const taskRows = todo
    .filter((row) => row.visible)
    .toSorted((a, b) => Number(!!b.amount) - Number(!!a.amount))
    .map(({ id, amount, unit, ...row }) => (
      <ListRow
        key={id}
        {...row}
        tail={
          id === 'bills' ? (
            metrics[1].value
          ) : countsPending &&
            (id === 'orders' || id === 'meters' || id === 'bookings') ? (
            <Skeleton className="tw:w-9 tw:h-3" />
          ) : amount == null ? (
            '—'
          ) : (
            amount + unit
          )
        }
      />
    ));
  return (
    <>
      {data.partial && (
        <Notice
          message={
            data.failedApartmentIds.map((id) => label(id)).join('、') +
            ' 读取失败，以下仅统计已加载公寓'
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
        <DashboardMain>
          <Overview date={data.businessDay} metrics={metrics} onTasks={tasks} />
          <ReviewSummary only={false} />
          <div className="tw:min-w-0 tw:max-desktop:order-last tw:max-desktop:w-full">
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
                      title={
                        a.address
                          ? a.apartmentName
                          : label(a.apartmentId, a.apartmentName)
                      }
                      address={
                        a.address
                          ? scope.apartments.find(
                              (m) => m.apartmentId === a.apartmentId,
                            )?.addressDetail
                          : undefined
                      }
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
                        items ? (
                          <MiniMatrix
                            units={items.map((r) => ({
                              id: r.roomId,
                              no: r.roomNo,
                              floor: r.floor,
                              tone: status(r.days[0]),
                            }))}
                          />
                        ) : rooms.loading &&
                          !rooms.error &&
                          !!a.rooms &&
                          can(a.apartmentId, 'room:view') ? (
                          <RoomSkeleton />
                        ) : undefined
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
          </div>
        </DashboardMain>
        <DashboardAside>
          <QuickActions
            items={[
              {
                id: 'Charge',
                icon: 'Charge',
                label: access.collect ? '登记收款' : '查看账单',
                disabled: !access.bills,
                count: data.partial ? undefined : access.count,
                onClick: access.collect ? () => show('collect') : go('/bills'),
              },
              {
                id: 'Sign',
                icon: 'Sign',
                label: access.sign ? '创建租约' : '查看租约',
                disabled: !access.sign && !access.leases,
                onClick: access.sign ? () => show('sign') : go('/leases'),
              },
              {
                id: 'Meter',
                icon: 'Meter',
                label: access.meter ? '水电抄表' : '查看抄表',
                disabled: !access.bills,
                count: count('recordable'),
                onClick: () => show('read'),
              },
              {
                id: 'Tasks',
                icon: 'Tasks',
                label:
                  access.orders && access.leases ? '工单与退房' : '查看待办',
                count: combined,
                onClick: tasks,
              },
            ]}
          />

          <DashboardPanel>
            <h2>待办事务</h2>
            {taskRows}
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
        <Drawer title="查看任务" grouped onClose={() => show('')}>
          {taskRows.length ? (
            <Card>{taskRows}</Card>
          ) : (
            <small>当前范围没有可查看的待办</small>
          )}
          {(access.sign || charge || access.expenses) && (
            <>
              <h3 className="tw:mt-lg tw:mb-sm">快捷办理</h3>
              <Grid columns={3}>
                {access.sign && (
                  <Button
                    appearance="soft"
                    onClick={go('/recruit?view=reserve')}
                  >
                    新增预订
                  </Button>
                )}
                {charge && (
                  <Button appearance="soft" onClick={go('/bills?view=charge')}>
                    临时收费
                  </Button>
                )}
                {access.expenses && (
                  <Button appearance="soft" onClick={go('/expenses?item=new')}>
                    登记支出
                  </Button>
                )}
              </Grid>
            </>
          )}
        </Drawer>
      )}
      {((visitsEnabled && task === 'visits') ||
        task === 'bookings' ||
        task === 'sign') && (
        <RecruitPage
          task={{ view: task, back: tasks, close: () => show('') }}
        />
      )}
      {selected && (
        <ApartmentDetail
          id={task}
          name={label(task, selected.apartmentName)}
          summary={selected}
          close={() => show('')}
        />
      )}
    </>
  );
}
