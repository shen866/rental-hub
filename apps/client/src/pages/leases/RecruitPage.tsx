import {
  bookingsControllerList,
  leasesControllerList,
  roomsControllerList,
  visitsControllerList,
  type Booking,
  type VisitDto,
} from '@rental-hub/api-client';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useScope } from '../../auth/useScope';
import { Notice, TaskDrawer } from '../../components/business';
import {
  Button,
  Card,
  Drawer,
  Grid,
  ListRow,
  LoadingState,
  shiftDay,
  Steps,
  Tag,
  useSuccess,
  StickyGroup,
} from '../../components/ui';
import type { StepDefinition } from '../../components/ui';
import { allPages } from '../../lib/allPages';
import CashRecovery from '../bills/CashRecovery';
import RoomDetails from '../rooms/RoomDetails';
import { monthlyRents, roomLayout } from '../rooms/useInventory';
import { useRooms } from '../rooms/useRooms';
import { LeaseCard } from './LeaseCard';
import { localTime, type ProspectRow } from './prospect/prospectData';
import { prospectViews } from './prospect/prospectViews';
import { RecruitView } from './RecruitView';
import { RentalPicker } from './RentalPicker';
import { ScheduleTools } from './ScheduleTools';
import { signingSteps } from './signingTerms';
import SignLease, { signDrawerClasses, signFooterClasses } from './SignLease';
import { ViewingPicker } from './ViewingPicker';

type Entry = {
  tab:
    | keyof typeof prospectViews
    | '房间详情'
    | '编辑房间'
    | '直接签约'
    | '办理签约';
  row?: ProspectRow;
};
const recruitViews = new Map(Object.entries(prospectViews));
const intents: Record<string, Entry['tab']> = {
  sign: '直接签约',
  reserve: '新增预订',
  visit: '安排带看',
};
const steps: Record<string, StepDefinition[]> = {
  新增预订: [
    { id: 'room', label: '选择房间' },
    { id: 'booking', label: '预订信息' },
    { id: 'review', label: '核对预订' },
  ],
  安排带看: [
    { id: 'room', label: '选择房间' },
    { id: 'visit', label: '带看信息' },
  ],
};

/** 以公寓和房间共同定位，带看可包含即将到期的在租房，预订与签约只选可出租房。 */
export default function RecruitPage({
  task,
}: {
  task?: {
    view: 'visits' | 'bookings' | 'sign';
    back: () => void;
    close: () => void;
  };
}) {
  const { scope, label, can, refresh } = useScope();
  const location = useLocation();
  const navigate = useNavigate();
  const intent = task?.view ?? new URLSearchParams(location.search).get('view');
  const client = useQueryClient();
  const success = useSuccess();
  const [tab, select] = useState(
    intent === 'visits'
      ? '预约带看'
      : intent === 'bookings'
        ? '预订'
        : '可带看',
  );
  const [byApt, sort] = useState(false);
  const [trail, set] = useState<Entry[]>(() =>
    intents[intent] ? [{ tab: intents[intent] }] : [],
  );
  const current = trail.at(-1);
  const { last, byApartment, error, loading } = useRooms();
  const groups = Array.from(byApartment);
  const queries = useQueries({
    queries: groups.map(([id]) => ({
      queryKey: [...scope.queryKey, id, 'recruitment'],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        const rooms = await allPages((page, pageSize) =>
          roomsControllerList({ page, pageSize }, request),
        );
        const leases =
          can(id, 'lease:view') && rooms.some((r) => r.targetRent == null)
            ? await allPages((page, pageSize) =>
                leasesControllerList(
                  { activity: 'OCCUPIED', page, pageSize },
                  request,
                ),
              )
            : [];
        const visits: VisitDto[] = can(id, 'lease:view')
          ? await allPages((page, pageSize) =>
              visitsControllerList({ page, pageSize }, request),
            )
          : [];
        const bookings: Booking[] =
          can(id, 'lease:view') || can(id, 'lease:manage')
            ? await allPages((page, pageSize) =>
                bookingsControllerList(
                  { page, pageSize, status: 'OPEN' },
                  request,
                ),
              )
            : [];
        return {
          rents: monthlyRents(leases),
          rooms: new Map(rooms.map((r) => [r.id, r])),
          visits: Map.groupBy(
            visits.filter((v) => !v.closedAt),
            (v) => v.roomId,
          ),
          bookings: Map.groupBy(bookings, (b) => b.roomId),
        };
      },
    })),
  });
  const failed = queries.find((r) => r.error);
  if (
    task &&
    (error ||
      last?.partial ||
      failed ||
      !last ||
      loading ||
      queries.some((q) => !q.data))
  )
    return (
      <Drawer
        title={
          task.view === 'sign'
            ? '创建租约'
            : task.view === 'visits'
              ? '带看安排'
              : '意向签约'
        }
        onClose={task.close}
        onBack={task.back}
      >
        {error || last?.partial || failed ? (
          <Notice
            message="房态不完整"
            error={error ?? failed?.error}
            retry={refresh}
          />
        ) : (
          <LoadingState>正在读取任务…</LoadingState>
        )}
      </Drawer>
    );
  if (error || last?.partial || failed)
    return (
      <Notice
        message="房态不完整"
        error={error ?? failed?.error}
        retry={refresh}
      />
    );
  if (!last || loading || queries.some((r) => !r.data))
    return <LoadingState>正在加载招租房源…</LoadingState>;
  const today = last.businessDay;
  const units = groups.flatMap(([id, rooms], i) =>
    rooms.map((room) => {
      const info = queries[i].data;
      const profile = info.rooms.get(room.roomId);
      const day = room.days[0];
      const rent = profile?.targetRent ?? info.rents.get(day.leaseId);
      const apartment = label(id, room.apartmentName);
      const checkout = ['CHECKOUT', 'TRANSFER_OUT', 'HANDOVER'].includes(
        day.plan,
      )
        ? day.planDate
        : undefined;
      const expires = day.endDate;
      const vacant = day.signing === 'DIRECT';
      const planned =
        day.occupancy === 'OCCUPIED' &&
        !!(
          checkout ||
          (expires && expires >= today && expires <= shiftDay(today, 7))
        );
      return {
        id: id + ':' + room.roomId,
        no: room.roomNo,
        room,
        profile,
        apartmentId: id,
        apartment,
        floor: String(room.floor ?? '其他'),
        planned,
        vacant,
        checkout,
        expires,
        layout: roomLayout(profile),
        direction: profile?.direction,
        area: profile?.area,
        rent,
        price: rent != null ? '¥' + rent.toLocaleString('zh-CN') : '待定价',
        visits: info.visits.get(room.roomId) ?? [],
        bookings: info.bookings.get(room.roomId) ?? [],
      };
    }),
  );
  const pool = units.filter((u) => {
    const d = u.room.days[0];
    return (
      d.operation === 'OPERATING' &&
      d.maintenance === 'NONE' &&
      d.booking === 'NONE' &&
      (u.vacant || u.planned)
    );
  });
  const visit = tab === '预约带看';
  const add = visit ? '安排带看' : '新增预订';
  const schedule = units
    .flatMap((u) => {
      const entries: ProspectRow[] = visit
        ? u.visits.map((visit) => ({ ...u, visit }))
        : u.bookings.map((booking) => ({ ...u, booking }));
      return entries.map((row) => {
        const date = row.visit
          ? localTime(row.visit.startsAt).slice(0, 10)
          : row.booking.checkInDate;
        const time = row.visit
          ? localTime(row.visit.startsAt).slice(11)
          : '预计入住';
        const caption = !date
          ? '日期待定'
          : (date === today
              ? '今天 · '
              : date === shiftDay(today, 1)
                ? '明天 · '
                : '') +
            (date.slice(0, 4) === today.slice(0, 4)
              ? ''
              : date.slice(0, 4) + '年') +
            Number(date.slice(5, 7)) +
            '月' +
            Number(date.slice(8)) +
            '日';
        return {
          row,
          u,
          date,
          time,
          person: row.visit ?? row.booking,
          key: byApt ? u.apartment : caption,
        };
      });
    })
    .sort(
      (a, b) =>
        (byApt ? a.key.localeCompare(b.key, 'zh-CN') : 0) ||
        (a.date + a.time).localeCompare(b.date + b.time),
    );
  const push = (tab: Entry['tab'], row?: ProspectRow) =>
    set((t) => [...t, { tab, row }]);
  const close = () => {
    set([]);
    if (task?.view === 'sign') task.close();
    else if (intents[intent]) void navigate('/recruit', { replace: true });
  };
  const back = () =>
    task?.view === 'sign' && trail.length === 1
      ? close()
      : set((t) => t.slice(0, -1));
  const manage = scope.apartments.some((a) =>
    can(a.apartmentId, 'lease:manage'),
  );
  function finish(message: string) {
    success(message);
    close();
    void client.invalidateQueries({ queryKey: scope.queryKey });
  }
  const picker =
    current?.tab === '安排带看'
      ? '带看'
      : current?.tab === '新增预订'
        ? '预订'
        : '签约';
  /** 打开选房面板时才计算可办理的候选集合。 */
  function roomSelection(tab: Entry['tab']) {
    return {
      today,
      selected: [],
      items: pool.filter(
        (u) =>
          can(u.apartmentId, 'lease:manage') && (picker === '带看' || u.vacant),
      ),
      onSelect: ([id]: string[]) =>
        push(
          tab,
          pool.find((r) => r.id === id),
        ),
    };
  }
  const requested = new URLSearchParams(location.search).get('room');
  const row: ProspectRow | undefined =
    current?.row ??
    (requested && current?.tab === '直接签约'
      ? pool.find(
          (u) =>
            u.room.roomId === requested &&
            u.vacant &&
            can(u.apartmentId, 'lease:manage'),
        )
      : undefined);
  const Prospect = recruitViews.get(current?.tab);
  const signing = ['直接签约', '办理签约'].includes(current?.tab);
  const labels =
    row && trail.at(-2)?.tab !== current?.tab ? undefined : steps[current?.tab];
  return (
    <>
      {task ? (
        !current && (
          <Drawer
            title={visit ? '带看安排' : '意向签约'}
            footer={
              visit &&
              manage && (
                <Button appearance="soft" onClick={() => push(add)}>
                  安排带看
                </Button>
              )
            }
            onClose={task.close}
            onBack={task.back}
          >
            {!schedule.length ? (
              <Notice message={visit ? '暂无待跟进带看' : '暂无待签约预订'} />
            ) : (
              <Card>
                {schedule.map(({ row, u, person, date, time }) => (
                  <ListRow
                    key={u.id + person.id}
                    icon={visit ? 'Visit' : 'Book'}
                    title={u.apartment + ' · ' + u.no}
                    description={person.contactName + ' · ' + date + ' ' + time}
                    tail={visit ? '带看' : '预订'}
                    onClick={() => push(visit ? '带看详情' : '预订详情', row)}
                  />
                ))}
              </Card>
            )}
          </Drawer>
        )
      ) : (
        <>
          <RecruitView
            today={today}
            tab={tab}
            select={(v) => {
              select(v);
              sort(false);
            }}
            pool={pool}
            pick={(id) =>
              push(
                '带看房间',
                pool.find((r) => r.id === id),
              )
            }
            sign={manage ? () => push('直接签约') : undefined}
            schedule={
              <>
                <ScheduleTools
                  byApt={byApt}
                  visit={visit}
                  sort={() => sort(!byApt)}
                  add={manage ? () => push(add) : undefined}
                />
                {Array.from(
                  Map.groupBy(schedule, (s) => s.key),
                  ([key, group]) => (
                    <StickyGroup
                      headingClassName="tw:[--group-top:var(--viewbar-height)]"
                      key={key}
                      title={key}
                      count={group.length + (visit ? ' 组带看' : ' 间预订')}
                    >
                      <div className="tw:mb-card-gap tw:min-w-0">
                        <Grid gap="lg">
                          {group.map(({ row, u, person, date, time }) => (
                            <LeaseCard
                              key={u.id + person.id}
                              title={u.apartment + ' · ' + u.no}
                              person={person.contactName}
                              term={date + ' ' + time}
                              rent={u.price}
                              tag={
                                <Tag compact tone={visit ? 'info' : 'purple'}>
                                  {visit ? '待带看' : '已预订'}
                                </Tag>
                              }
                              onClick={() =>
                                push(visit ? '带看详情' : '预订详情', row)
                              }
                            />
                          ))}
                        </Grid>
                      </div>
                    </StickyGroup>
                  ),
                )}
              </>
            }
          />
          {scope.apartments.map((a) => (
            <CashRecovery key={a.membershipId} member={a} />
          ))}
        </>
      )}
      {current &&
        (current.tab === '房间详情' || current.tab === '编辑房间' ? (
          <RoomDetails
            initialEdit={current.tab === '编辑房间'}
            room={row.room}
            today={today}
            close={back}
            calendar={() =>
              void navigate('/rooms?view=calendar&apt=' + row.room.apartmentId)
            }
          />
        ) : signing && row ? (
          <SignLease
            canChangeRoom={
              current.tab === '直接签约' && trail.at(-2)?.tab === '直接签约'
            }
            room={row.room}
            today={today}
            booking={row.booking}
            contact={row.booking ?? row.visit}
            visitId={row.visit?.id}
            onBack={back}
            onClose={close}
            onSigned={() => finish('签约成功')}
          />
        ) : (
          <TaskDrawer
            className={signing ? signDrawerClasses : undefined}
            footerClassName={signing ? signFooterClasses : undefined}
            footer={
              signing && <small>仅显示可签约房间，点选后填写租客信息。</small>
            }
            title={
              signing
                ? '创建租约'
                : current.tab === '带看房间'
                  ? '看房信息'
                  : current.tab
            }
            grouped={
              signing ||
              ['带看详情', '预订详情', '带看房间'].includes(current.tab)
            }
            onClose={close}
            onBack={
              task || trail.length > 1 ? back : signing ? close : undefined
            }
            progress={
              labels ? { steps: labels, current: row ? 1 : 0 } : undefined
            }
          >
            {signing && <Steps items={signingSteps} current={0} />}
            {!row ? (
              picker === '带看' ? (
                <ViewingPicker {...roomSelection(current.tab)} />
              ) : (
                <RentalPicker key={picker} {...roomSelection(current.tab)} />
              )
            ) : (
              <Prospect
                key={current.tab}
                {...row}
                today={today}
                go={(name, visit) =>
                  push(name, visit ? { ...row, visit } : row)
                }
                finish={finish}
              />
            )}
          </TaskDrawer>
        ))}
    </>
  );
}
