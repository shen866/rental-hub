import { clsx } from 'clsx';
import {
  bookingsControllerList,
  leaseChargesControllerDeposit,
  leasesControllerGetById,
  meterReadingsControllerListTasks,
  roomsControllerGetById,
  visitsControllerList,
  workOrdersControllerList,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import {
  DetailSummary,
  RoomMarkers,
  SummaryActions,
  LeaseAmounts,
  Notice,
  TaskDrawer,
} from '../../components/business';
import {
  ActionGrid,
  Flex,
  Info,
  ListRow,
  useSuccess,
  type Action,
} from '../../components/ui';
import { money } from '../../lib/money';
import { useRead } from '../../lib/operations';
import LeaseDetails from '../leases/LeaseDetails';
import Prospect from '../leases/Prospect';
import SignLease from '../leases/SignLease';
import { useLeasePanels } from '../leases/useLeasePanels';
import { Batch } from '../meter-readings/Batch';
import { NewOrder } from '../work-orders/NewOrder';
import WorkOrders from '../work-orders/WorkOrders';
import { RoomProfile } from './RoomProfile';
import RoomRecords from './RoomRecords';
import { roomAppearance } from './status';
import { roomSpec } from './useInventory';

/** 房间入口只办理当前房态的业务，日历里的历史与推演不作为写入依据。 */
export default function RoomDetails({
  room,
  today,
  close,
  calendar,
  initialEdit = false,
}: {
  room: WorkspaceRoomDto;
  today: string;
  close: () => void;
  calendar: () => void;
  initialEdit?: boolean;
}) {
  const { scope, can, label } = useScope();
  const success = useSuccess();

  const client = useQueryClient();
  const { apartmentId: id, roomId, roomNo } = room;
  const day = room.days[0];
  const { leaseId, bookingId } = day;
  const title = label(id, room.apartmentName) + ' · ' + roomNo;
  const [tab, set] = useState(
    initialEdit && can(id, 'room:manage') ? '编辑房间' : '房间信息',
  );
  const [fromVisit, setFromVisit] = useState(false);
  const [contract, select] = useState('');
  const { panel, setPanel, back, labels: steps } = useLeasePanels();
  const allow = (permission: string) => can(id, permission);
  const view = allow('lease:view'),
    manage = allow('lease:manage') && view;
  const leased = day.occupancy === 'OCCUPIED',
    reserved = day.booking === 'RESERVED',
    repair = day.maintenance === 'BLOCKING';
  const repairs = useRead(
    id,
    ['open-repairs', roomId],
    (r) =>
      workOrdersControllerList({ roomId, scope: 'OPEN', pageSize: 100 }, r),
    repair && allow('work_order:view'),
  );
  const profile = useRead(id, ['room', roomId], (r) =>
    roomsControllerGetById(roomId, r),
  );
  const lease = useRead(
    id,
    ['room-lease', leaseId],
    (r) => leasesControllerGetById(leaseId, r),
    !!leaseId && view,
  );
  const charges = useRead(
    id,
    ['deposit', leaseId],
    (r) => leaseChargesControllerDeposit(leaseId, r),
    !!leaseId && allow('bill:view'),
  );
  const bookings = useRead(
    id,
    ['booking', bookingId],
    (r) => bookingsControllerList({ bookingId }, r),
    reserved && !!bookingId && view,
  );
  const visits = useRead(
    id,
    ['visits', roomId],
    (r) => visitsControllerList({ roomId }, r),
    view && !leased && !reserved,
  );
  const tasks = useRead(
    id,
    ['room-tasks', roomId],
    (r) =>
      meterReadingsControllerListTasks(
        { keyword: roomNo, upcomingDays: 30, pageSize: 100 },
        r,
      ),
    leased && allow('bill:view') && allow('meter:record'),
  );
  const booking = bookings.data?.items.find(
    (b) => b.roomId === roomId && b.id === bookingId,
  );
  const [visitId, pickVisit] = useState('');
  const activeVisits = visits.data?.items.filter((v) => !v.closedAt) ?? [];
  const visit = activeVisits.find((v) => v.id === visitId) ?? activeVisits[0];
  const pending =
    tasks.data?.items.filter(
      (t) =>
        t.roomId === roomId &&
        t.leaseId === leaseId &&
        t.readingStatus !== 'READ',
    ) ?? [];

  const finish = async (message: string) => {
    success(message);
    close();
    await client.invalidateQueries({ queryKey: scope.queryKey });
  };
  function open(lease: string, name = '租约详情') {
    select(lease);
    setPanel(name);
  }
  function returnToRoom() {
    if (contract) {
      if (panel !== '租约详情') back();
      else {
        select('');
        if (lease.isEnabled) void lease.refetch();
      }
    } else {
      setFromVisit(false);
      set('房间信息');
    }
  }
  if (contract)
    return (
      <TaskDrawer
        title={panel}
        grouped={panel === '租约详情' || panel === '临时收费'}
        progress={steps ? { steps, current: 0 } : undefined}
        onClose={close}
        onBack={returnToRoom}
      >
        <LeaseDetails
          key={contract}
          row={{ id: contract, apartmentId: id }}
          panel={panel}
          back={back}
          setPanel={setPanel}
          openRelated={(id) => open(id)}
          today={today}
        />
      </TaskDrawer>
    );
  const items: Action[] = [];
  function add(
    label: string,
    icon: Action['icon'],
    onClick = () => set(label),
  ) {
    items.push({ id: icon + ':' + label, label, icon, onClick });
  }
  if (leased && leaseId && view) {
    add('租约详情', 'File', () => open(leaseId));
    if (charges.data?.totalDueAmount && allow('payment:collect'))
      add('登记收款', 'Charge', () => open(leaseId, '登记收款'));
    else if (charges.data && allow('bill:manage'))
      add('临时收费', 'Charge', () => open(leaseId, '临时收费'));
    if (day.plan === 'CHECKOUT' && manage)
      add('退房结算', 'Receipt', () => open(leaseId, '退房结算'));
    else if (pending.length) add('水电抄表', 'Meter');
    else if (
      manage &&
      lease.data?.canSettle &&
      lease.data.status === 'ACTIVE' &&
      !lease.data.hasExpired &&
      lease.data.endDate &&
      !lease.data.plannedTransferRoomId
    )
      add('办理续租', 'File', () => open(leaseId, '办理续租'));
  } else if (reserved && booking) {
    add('预订详情', 'Book');
    if (manage && !repair && day.signing === 'BOOKING_ONLY')
      add('办理签约', 'Sign');
  } else if (
    !leased &&
    !reserved &&
    !repair &&
    manage &&
    day.operation === 'OPERATING'
  ) {
    if (visit) add('带看安排', 'Visit');
    else add('安排带看', 'Visit');
    if (day.signing === 'DIRECT') {
      add('新增预订', 'Book');
      add('直接签约', 'Sign');
    }
  }
  if (repair && allow('work_order:view')) add('处理工单', 'Wrench');
  else if (allow('work_order:manage')) add('报修', 'Wrench');
  add('房源日历', 'Calendar', calendar);
  if (view) add('办理记录', 'History', () => set('租住与办理记录'));
  if (allow('ledger:view'))
    add('经营分析', 'Histogram', () => set('房间经营分析'));
  if (allow('bill:view')) add('水电读数', 'MeterLog');
  const { tone, badge, markers } = roomAppearance(day, !!visit);
  const person = leased
    ? lease.data?.tenant.name
    : reserved
      ? booking?.contactName
      : (visit?.contactName ?? '暂无租客');
  const term = lease.data
    ? lease.data.startDate.slice(0, 10) +
      ' 至 ' +
      (lease.data.endDate?.slice(0, 10) ?? '不定期')
    : '—';
  const rent = profile.data?.targetRent;
  const failed = [
    repairs,
    profile,
    lease,
    charges,
    bookings,
    visits,
    tasks,
  ].find((q) => q.error);
  if (tab === '直接签约' || tab === '办理签约')
    return (
      <SignLease
        room={room}
        today={today}
        contact={booking ?? (fromVisit ? visit : undefined)}
        booking={booking}
        visitId={fromVisit ? visit?.id : undefined}
        onClose={close}
        onBack={returnToRoom}
        onSigned={() => void finish('签约成功')}
      />
    );
  return (
    <TaskDrawer
      title={tab === '房间信息' ? '房间详情' : tab}
      progress={
        tab === '新增预订'
          ? {
              steps: [
                { id: 'booking', label: '预订信息' },
                { id: 'review', label: '核对预订' },
              ],
              current: 0,
            }
          : undefined
      }
      grouped={tab === '房间信息'}
      onClose={close}
      onBack={
        tab === '房间信息' ? undefined : initialEdit ? close : returnToRoom
      }
    >
      {failed && (
        <Notice
          error={failed.error}
          busy={failed.isFetching}
          retry={() => void failed.refetch()}
        />
      )}
      {tab === '房间信息' && (
        <div>
          <DetailSummary
            actions={
              <SummaryActions
                name="房间"
                edit={
                  allow('room:manage') && profile.data
                    ? () => set('编辑房间')
                    : undefined
                }
                view={
                  <div>
                    <Info label="房间">{title}</Info>
                    <Info label="楼层">{room.floor} 层</Info>
                    <Info label="房态">
                      {[badge, markers].filter(Boolean).join(' · ')}
                    </Info>
                    {profile.data ? (
                      <>
                        <Info label="房型">{roomSpec(profile.data)}</Info>
                        <Info label="挂牌月租">
                          {rent == null ? '待定价' : money(rent)}
                        </Info>
                      </>
                    ) : (
                      <Notice
                        message="正在读取房间资料…"
                        error={profile.error}
                      />
                    )}
                  </div>
                }
              />
            }
            kind="unit"
            roomTone={tone}
            title={title}
            description={roomSpec(profile.data)}
            icon="Door"
            tag={
              <>
                <span
                  className={clsx(
                    'tw:text-micro tw:font-semibold tw:whitespace-nowrap tw:text-inverse',
                    'tw:rounded-tag tw:bg-inverse/10',
                    'tw:py-0.75 tw:px-sm',
                  )}
                >
                  {badge}
                </span>
                <RoomMarkers markers={markers} />
              </>
            }
          >
            <Flex align="center" justify="space-between" data-summary-row="">
              {repair && !leased
                ? '维修事项'
                : reserved
                  ? '预订人'
                  : visit
                    ? '意向租客'
                    : '租客'}
              <b>
                {repair && !leased
                  ? repairs.data?.items
                      .filter((o) => o.affectsRental)
                      .map((o) => o.description)
                      .join('、') || '维修中'
                  : (person ?? '—')}
              </b>
            </Flex>
            <Flex align="center" justify="space-between" data-summary-row="">
              {leased
                ? '租期'
                : reserved
                  ? '预计入住'
                  : visit
                    ? '带看时间'
                    : '房间状态'}
              <b>
                {leased
                  ? term
                  : reserved
                    ? booking?.checkInDate
                    : visit
                      ? new Date(visit.startsAt).toLocaleString('zh-CN', {
                          timeZone: 'Asia/Shanghai',
                          month: '2-digit',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : repair
                        ? '维修中'
                        : badge}
              </b>
            </Flex>
            {leased && rent != null && (
              <Flex align="center" justify="space-between" data-summary-row="">
                挂牌月租<b>{money(rent)}</b>
              </Flex>
            )}
            {leased ? (
              <LeaseAmounts
                monthlyRent={formatAmount(charges.data?.monthlyRent)}
                deposit={
                  allow('deposit:view')
                    ? formatAmount(charges.data?.balance)
                    : undefined
                }
                outstanding={formatAmount(charges.data?.totalDueAmount)}
              />
            ) : (
              <Flex
                align="center"
                justify="space-between"
                className="tw:border-t tw:border-inverse/20 tw:pt-md"
              >
                <span>挂牌月租</span>
                <b className="tw:text-subtitle">
                  {rent == null ? '待定价' : money(rent)}
                </b>
              </Flex>
            )}
          </DetailSummary>
          {activeVisits.length > 1 &&
            !repair &&
            activeVisits.map((v) => (
              <ListRow
                key={v.id}
                title={v.contactName}
                description={new Date(v.startsAt).toLocaleString('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                  dateStyle: 'short',
                  timeStyle: 'short',
                })}
                icon="Visit"
                onClick={() => {
                  pickVisit(v.id);
                  set('带看安排');
                }}
              />
            ))}
          <ActionGrid items={items} />
          {repair && (
            <Notice message="维修工单尚未验收，暂不能安排带看、预订或签约。" />
          )}
        </div>
      )}
      {tab === '编辑房间' && profile.isLoading && (
        <Notice message="正在读取房间资料…" />
      )}
      {tab === '编辑房间' && allow('room:manage') && profile.data && (
        <RoomProfile
          profile={profile.data}
          room={room}
          saved={() => finish('已更新房间资料')}
        />
      )}
      {[
        '带看安排',
        '安排带看',
        '修改带看',
        '带看跟进',
        '新增预订',
        '预订详情',
        '修改预订',
        '办理记录',
      ].includes(tab) && (
        <Prospect
          key={tab}
          tab={tab === '带看安排' ? '带看详情' : tab}
          room={room}
          profile={profile.data}
          booking={booking}
          visit={
            fromVisit || ['带看安排', '带看跟进', '修改带看'].includes(tab)
              ? visit
              : undefined
          }
          visits={visits.data?.items.filter((v) => !v.closedAt)}
          today={today}
          go={(name) => {
            setFromVisit(
              tab === '带看安排' && ['新增预订', '直接签约'].includes(name),
            );
            set(name === '房间详情' ? '房间信息' : name);
          }}
          finish={(message) => void finish(message)}
        />
      )}
      {tab === '报修' && (
        <NewOrder
          id={id}
          rooms={[room]}
          done={() => void finish('已创建工单')}
        />
      )}
      {tab === '处理工单' && <WorkOrders id={id} roomId={roomId} />}
      {tab === '水电抄表' && <Batch rows={pending} />}
      {['租住与办理记录', '房间经营分析', '水电读数'].includes(tab) && (
        <RoomRecords
          room={room}
          today={today}
          tab={tab}
          open={open}
          records={() => set('租住与办理记录')}
        />
      )}
    </TaskDrawer>
  );
}

function formatAmount(amount?: number) {
  return amount == null ? undefined : money(amount);
}
