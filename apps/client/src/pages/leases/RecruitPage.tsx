import { useConfirmation } from '../../components/ui/Confirmation';
import { FormDate, FormChoice } from '../../components/ui/FormPanels';
import { LoadingState, CardGrid } from '../../components/ui/Layout';
import { Segments, Button } from '../../components/ui/Controls';
import { TextInput } from '../../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import { ProspectCard } from '../../components/business/ProspectCard';
import { Picker } from '../../components/business/Picker';
import { useLocation } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  bookingsControllerClose,
  bookingsControllerList,
  visitsControllerList,
  visitsControllerCreate,
  visitsControllerUpdate,
  pendingCash,
  type VisitDto,
  type Booking,
  type WorkspaceRoomDto,
  type PaymentMethod,
  type OperatingApartmentDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import Drawer from '../../components/ui/Drawer';
import Notice from '../../components/ui/Notice';
import ActionError from '../../components/business/ActionError';
import { money } from '../../lib/money';
import MethodField, { methods } from '../bills/MethodField';
import CashRecovery from '../bills/CashRecovery';
import { useRooms } from '../rooms/useRooms';
import SignLease from './SignLease';

type Selection = {
  room: WorkspaceRoomDto;
  visit?: VisitDto;
  booking?: Booking;
  initialMode?: string;
};
function localTime(value: string) {
  return new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16);
}
function available(room: WorkspaceRoomDto) {
  const day = room.days[0];
  return (
    day?.operation === 'OPERATING' &&
    day.maintenance === 'NONE' &&
    day.booking === 'NONE' &&
    (day.signing === 'DIRECT' ||
      ['CHECKOUT', 'TRANSFER_OUT', 'HANDOVER'].includes(day.plan))
  );
}
/** 当前公寓内登记带看或实收，目标房间不可在提交中切换。 */
function Intent({
  selection,
  today,
  member,
  done,
}: {
  selection: Selection;
  today: string;
  member: OperatingApartmentDto;
  done: (tab: string) => void;
}) {
  const { scope, can } = useScope();
  const { room, visit, booking } = selection;
  const { apartmentId, roomId } = room;
  const [mode, setMode] = useState(
    booking ? '签约' : visit ? '跟进' : (selection.initialMode ?? '安排带看'),
  );
  const [requestId] = useState(() => crypto.randomUUID());
  const direct = room.days[0].signing === 'DIRECT';
  const save = useMutation({
    mutationFn: async ({ form, close }: { form: FormData; close: boolean }) => {
      const target = await scope.enter(apartmentId);
      const read = (key: string) => (form.get(key) as string).trim();
      const details = {
        roomId,
        contactName: read('contactName'),
        phone: read('phone'),
        note: read('note'),
      };
      if (mode === '登记预订') {
        const receipt = pendingCash(member.membershipId)?.receipt;
        await target.cash.book({
          visitId: visit?.id,
          ...details,
          checkInDate: read('checkInDate'),
          depositAmount: Number(read('depositAmount')),
          depositMethod: read('method') as PaymentMethod,
          requestId:
            receipt?.kind === 'booking' && receipt.roomId === roomId
              ? receipt.requestId
              : requestId,
        });
        return '预订';
      }
      const input = {
        ...details,
        startsAt: new Date(read('startsAt') + ':00+08:00').toISOString(),
      };
      if (visit)
        await visitsControllerUpdate(
          visit.id,
          { ...input, closed: close, version: visit.version },
          target.request,
        );
      else await visitsControllerCreate(input, target.request);
      return '预约带看';
    },
    onSuccess: done,
  });
  /** 区分保存和结束，携带原记录版本。 */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({
      form: new FormData(event.currentTarget),
      close:
        (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ===
        'close',
    });
  }
  return (
    <>
      {!booking && direct && (
        <Segments
          label="办理事项"
          disabled={save.isPending}
          items={[
            visit ? '跟进' : '安排带看',
            ...(can(apartmentId, 'payment:collect') ? ['登记预订'] : []),
            '签约',
          ]}
          value={mode}
          onChange={(m) => {
            save.reset();
            setMode(m);
          }}
        />
      )}
      {mode === '签约' ? (
        <SignLease
          room={room}
          booking={booking}
          visitId={visit?.id}
          contact={booking ?? visit}
          today={today}
        />
      ) : (
        <form className="stack" onSubmit={submit}>
          <label>
            意向人
            <TextInput
              name="contactName"
              required
              maxLength={100}
              defaultValue={visit?.contactName}
            />
          </label>
          <label>
            联系电话
            <TextInput
              name="phone"
              type="tel"
              required
              pattern="1[0-9]{10}"
              defaultValue={visit?.phone}
            />
          </label>
          {mode === '登记预订' ? (
            <>
              <div className="controlField">
                计划入住日
                <FormDate
                  fieldTitle="计划入住日"
                  type="date"
                  key="checkInDate"
                  name="checkInDate"
                  min={today}
                  defaultValue={today}
                  required
                />
              </div>
              <label>
                实收定金（元）
                <TextInput
                  name="depositAmount"
                  type="number"
                  min=".01"
                  step=".01"
                  required
                />
              </label>
              <MethodField />
              <small>
                仅登记已实收款。收款后不可手动取消，入住日结束后自动到期。转签时抵账。
              </small>
            </>
          ) : (
            <>
              <div className="controlField">
                带看时间（北京时间）
                <FormDate
                  fieldTitle="带看时间（北京时间）"
                  key="startsAt"
                  name="startsAt"
                  type="datetime-local"
                  required
                  defaultValue={visit ? localTime(visit.startsAt) : undefined}
                />
              </div>
              <small>带看不锁房。同一间房同一分钟只能保留一次带看。</small>
            </>
          )}
          <label>
            跟进备注
            <TextInput name="note" maxLength={500} defaultValue={visit?.note} />
          </label>
          <ActionError error={save.error} />
          <Button type="submit" disabled={save.isPending}>
            {mode === '登记预订' ? '确认已收定金' : '保存带看'}
          </Button>
          {visit && mode === '跟进' && (
            <Button
              variant="link"
              type="submit"
              disabled={save.isPending}
              value="close"
            >
              结束带看
            </Button>
          )}
        </form>
      )}
    </>
  );
}

/** 带看与预订按公寓独立翻页，房态只用于提示，提交仍由服务端复核。 */
export default function RecruitPage() {
  const askUser = useConfirmation();

  const { scope, can, label, refresh } = useScope();
  const rooms = useRooms();
  const location = useLocation();
  const intent = new URLSearchParams(location.search).get('view');
  const source = location.state as {
    apartmentId: string;
    roomNo: string;
    booking: boolean;
  } | null;
  const fromRoom =
    source &&
    scope.apartments.some(
      (a) =>
        a.apartmentId === source.apartmentId &&
        can(a.apartmentId, 'lease:view'),
    )
      ? source
      : null;
  const [id, setId] = useState(
    fromRoom?.apartmentId ?? scope.apartments[0]?.apartmentId,
  );
  const member = scope.apartments.find((a) => a.apartmentId === id);
  const [tab, setTab] = useState(
    fromRoom?.booking
      ? '预订'
      : member && can(id, 'lease:view')
        ? intent === 'visits'
          ? '预约带看'
          : intent === 'bookings'
            ? '预订'
            : '可带看'
        : '可带看',
  );

  const [page, setPage] = useState(1);
  const [selection, select] = useState<Selection>();
  const manage = can(id, 'lease:manage');
  const list = useQuery({
    queryKey: [...scope.queryKey, 'recruit', id, tab, page],
    enabled: !!member && tab !== '可带看',
    queryFn: async () => {
      const { request } = await scope.enter(id);
      const params = { page, pageSize: 20 };
      return tab === '预约带看'
        ? (await visitsControllerList(params, request)).data
        : (await bookingsControllerList(params, request)).data;
    },
  });
  function change(next: string) {
    setTab(next);
    setPage(1);
    select(undefined);
  }
  const close = useMutation({
    mutationFn: async (bookingId: string) =>
      bookingsControllerClose(bookingId, (await scope.enter(id)).request),
    onSuccess: () => void list.refetch(),
  });
  if (!member) return <Notice message="没有可查看的公寓" />;
  if (rooms.error || rooms.last?.partial)
    return <Notice message="房态不完整" error={rooms.error} retry={refresh} />;
  const today = rooms.last?.businessDay;
  if (!today || rooms.loading) return <LoadingState>加载房态中…</LoadingState>;
  const all = rooms.byApartment.get(id) ?? [];
  const directOnly =
    intent === 'sign' || (intent === 'reserve' && can(id, 'payment:collect'));
  const filtered = all.filter(
    (r) => available(r) && (!directOnly || r.days[0].signing === 'DIRECT'),
  );
  return (
    <div className="stack">
      <div className="controlField">
        招租公寓
        <FormChoice
          fieldTitle="招租公寓"
          value={id}
          onChange={(e) => {
            setId(e.target.value);

            change('可带看');
          }}
        >
          {scope.apartments.map((a) => (
            <option key={a.apartmentId} value={a.apartmentId}>
              {label(a.apartmentId, a.name)}
            </option>
          ))}
        </FormChoice>
      </div>
      {scope.apartments.map((a) => (
        <CashRecovery key={a.membershipId} member={a} />
      ))}
      <Segments
        label="招租视图"
        items={[
          '可带看',
          ...(can(id, 'lease:view') ? ['预约带看', '预订'] : []),
        ]}
        value={tab}
        onChange={change}
      />
      {tab === '可带看' ? (
        <>
          <Picker
            key={id}
            singleApartment
            initialQuery={fromRoom?.apartmentId === id ? fromRoom.roomNo : ''}
            mode="带看"
            today={today}
            selected={[]}
            disabled={!manage}
            items={filtered.map((r) => ({
              id: r.roomId,
              no: r.roomNo,
              apartmentId: id,
              apartment: member.name,
              floor: String(r.floor ?? '其他'),
              planned: r.days[0].signing !== 'DIRECT',
              checkout:
                r.days[0].signing !== 'DIRECT'
                  ? (r.days[0].planDate ?? undefined)
                  : undefined,
            }))}
            onSelect={([key]) => {
              const room = filtered.find((r) => r.roomId === key);
              if (room && manage) {
                const direct = room.days[0].signing === 'DIRECT';
                const initialMode =
                  direct && intent === 'sign'
                    ? '签约'
                    : direct &&
                        intent === 'reserve' &&
                        can(id, 'payment:collect')
                      ? '登记预订'
                      : '安排带看';
                select({ room, initialMode });
              }
            }}
          />
        </>
      ) : (
        <>
          <ActionError error={close.error} />
          {list.error ? (
            <Notice error={list.error} retry={() => void list.refetch()} />
          ) : !list.data ? (
            <LoadingState>加载中…</LoadingState>
          ) : !list.data.total ? (
            <Notice message="暂无记录" />
          ) : (
            <CardGrid>
              {list.data.items.map((row: VisitDto | Booking) => {
                const room = all.find((r) => r.roomId === row.roomId);
                const ended =
                  row.closedAt ||
                  ('checkInDate' in row &&
                    row.checkInDate &&
                    row.checkInDate < today);
                return (
                  <ProspectCard key={row.id} row={row} roomNo={room?.roomNo}>
                    {' '}
                    {'startsAt' in row ? (
                      <>
                        <span>
                          {localTime(row.startsAt).replace('T', ' ')} ·{' '}
                          {ended ? '已结束' : '待跟进'}
                        </span>
                        {manage && room && !ended && (
                          <Button
                            variant="link"
                            onClick={() => select({ room, visit: row })}
                          >
                            跟进带看
                          </Button>
                        )}
                      </>
                    ) : (
                      <>
                        <span>
                          {row.checkInDate} ·{' '}
                          {row.paymentId
                            ? '已转签'
                            : ended
                              ? '已结束'
                              : '待转签'}
                        </span>
                        {row.depositAmount != null && (
                          <span>
                            定金 {money(row.depositAmount)} ·{' '}
                            {methods[row.depositMethod]} ·{' '}
                            {row.paymentId
                              ? '已抵账 ' + row.paymentId
                              : '不可手动取消'}
                          </span>
                        )}
                        {manage && !ended && row.depositAmount == null && (
                          <Button
                            variant="link"
                            disabled={close.isPending}
                            onClick={() => {
                              void askUser('确认取消这条未收定金的预订？').then(
                                (ok) => {
                                  if (ok) close.mutate(row.id);
                                },
                              );
                            }}
                          >
                            取消预订
                          </Button>
                        )}
                        {manage &&
                          !ended &&
                          room &&
                          ['BOOKING_ONLY', 'DIRECT'].includes(
                            room.days[0].signing,
                          ) && (
                            <Button
                              variant="link"
                              onClick={() => select({ room, booking: row })}
                            >
                              办理转签
                            </Button>
                          )}
                      </>
                    )}
                  </ProspectCard>
                );
              })}
            </CardGrid>
          )}
          <div className="line">
            {page > 1 && (
              <Button variant="link" onClick={() => setPage(page - 1)}>
                上一页
              </Button>
            )}
            {list.data?.total > page * 20 && (
              <Button variant="link" onClick={() => setPage(page + 1)}>
                下一页
              </Button>
            )}
          </div>
        </>
      )}
      {selection && (
        <Drawer
          title={selection.room.roomNo + ' · 招租'}
          onClose={() => {
            select(undefined);
            void rooms.reload();
            if (tab !== '可带看') void list.refetch();
          }}
        >
          <Intent
            selection={selection}
            member={member}
            today={today}
            done={(next) => {
              change(next);
              void rooms.reload();
              if (next === tab) void list.refetch();
            }}
          />
        </Drawer>
      )}
    </div>
  );
}
