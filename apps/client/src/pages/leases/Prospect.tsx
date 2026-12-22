import {
  bookingsControllerChange,
  bookingsControllerClose,
  bookingsControllerHistory,
  bookingsControllerRefund,
  bookingsControllerReserve,
  pendingCash,
  useAccountAccessControllerChoices,
  visitsControllerCreate,
  visitsControllerUpdate,
  type Booking,
  type PaymentMethod,
  type Room,
  type VisitDto,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import {
  DetailSummary,
  SummaryActions,
  PaymentMethodField,
  methods,
  OperationError,
} from '../../components/business';
import { formFooterClasses } from '../../components/ui/styles';
import {
  ActionGrid,
  Button,
  Choice,
  ConfirmationDialog,
  DateField,
  Flex,
  FormItem,
  FormStack,
  Info,
  ListRow,
  Note,
  shiftDay,
  Tag,
  TextInput,
  useDrawerBusy,
  type Action,
} from '../../components/ui';
import { money } from '../../lib/money';
import { read, useRead } from '../../lib/operations';
import { roomLayout, roomSpec } from '../rooms/useInventory';
import { InfoPanel } from './InfoPanel';
import { RoomBrief } from './RoomBrief';
import { useDrawerStep } from '../../components/business';

export const localTime = (v: string) =>
  new Date(Date.parse(v) + 8 * 3600000).toISOString().slice(0, 16);
export type ProspectRow = {
  room: WorkspaceRoomDto;
  profile?: Room;
  visit?: VisitDto;
  booking?: Booking;
  visits?: VisitDto[];
};
type Props = ProspectRow & {
  tab: string;
  today: string;
  go: (name: string, visit?: VisitDto) => void;
  finish: (message: string) => void;
};

/** 房源与招租共用预订核对、带看跟进和预订转签入口。 */
export default function Prospect({
  room,
  profile,
  visit,
  booking,
  visits = [],
  tab,
  today,
  go,
  finish,
}: Props) {
  const { scope, can, label } = useScope();
  const { roomId, apartmentId: id, roomNo } = room;
  const member = scope.apartments.find((a) => a.apartmentId === id);
  const roomDescription = [
    roomLayout(profile) || '户型待补充',
    profile?.area == null ? '面积待补充' : profile.area + '㎡',
    profile?.direction ? '朝' + profile.direction : '朝向待补充',
  ].join(' · ');
  const title = label(id, room.apartmentName) + ' · ' + roomNo;
  const [requestId] = useState(() => crypto.randomUUID());
  const [confirm, setConfirm] = useState<
    '取消预订' | '到期处理' | '结束带看'
  >();
  const lapse = confirm === '到期处理';

  const choices = useAccountAccessControllerChoices({
    query: { enabled: !!visit && tab === '带看详情' },
  });
  const address = choices.data?.data.find((a) => a.apartmentId === id)?.address;
  const history = useRead(
    id,
    ['booking-history', booking?.id],
    (r) => bookingsControllerHistory(booking.id, r),
    tab === '办理记录' && !!booking,
  );
  const [draft, review] = useState<FormData>();

  const manage = can(id, 'lease:manage');
  const day = room.days[0];
  const free = day.signing === 'DIRECT';
  const reserve = tab === '新增预订' || tab === '修改预订';
  const person = booking ?? visit;
  useDrawerStep(draft ? 'last' : undefined);
  const save = useMutation({
    mutationFn: async (f: FormData) => {
      const target = await scope.enter(id);
      const r = target.request;
      if (f.has('cancel')) {
        if (booking.depositAmount)
          await bookingsControllerRefund(
            booking.id,
            { revision: booking.revision, amount: booking.depositAmount },
            r,
          );
        else await bookingsControllerClose(booking.id, r);
        return '预订已取消';
      }
      const contactName = read(f, 'name') || person?.contactName;
      const phone = read(f, 'phone') || person?.phone;
      if (reserve) {
        const input = {
          contactName,
          phone,
          checkInDate: read(f, 'date'),
          note: read(f, 'note'),
        };
        if (booking) {
          await bookingsControllerChange(
            booking.id,
            { ...input, revision: booking.revision },
            r,
          );
          return '已修改预订';
        }
        const data = { ...input, roomId, visitId: visit?.id, requestId };
        const depositAmount = Number(f.get('amount'));
        if (depositAmount) {
          if (pendingCash(member.membershipId))
            throw Error('请先核对上次收款结果');
          await target.cash.book({
            ...data,
            depositAmount,
            depositMethod: read(f, 'method') as PaymentMethod,
          });
        } else await bookingsControllerReserve(data, r);
        return '已新增预订';
      }
      const input = {
        roomId,
        contactName,
        phone,
        note:
          tab === '带看跟进'
            ? read(f, 'intent') + ' · ' + read(f, 'note')
            : (visit?.note ?? ''),
        startsAt: f.get('time')
          ? new Date(read(f, 'time') + ':00+08:00').toISOString()
          : visit.startsAt,
      };
      if (visit)
        await visitsControllerUpdate(
          visit.id,
          { ...input, closed: f.has('end'), version: visit.version },
          r,
        );
      else await visitsControllerCreate(input, r);
      return f.has('end')
        ? '带看已结束'
        : tab === '带看跟进'
          ? '已保存跟进'
          : '已保存带看安排';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);
  const rent =
    profile?.targetRent == null ? '待定价' : money(profile.targetRent);
  const items: Action[] = [];
  function add(label: string, icon: Action['icon'], run = () => go(label)) {
    items.push({
      id: icon + ':' + label,
      label,
      icon,
      onClick: run,
    });
  }
  function release() {
    setConfirm(undefined);
    if (lapse) return;
    const data = new FormData();
    data.set(confirm === '取消预订' ? 'cancel' : 'end', '1');
    save.mutate(data);
  }
  if (tab === '带看房间') {
    if (manage) add('安排带看', 'Visit');
    if (free && manage) {
      add('新增预订', 'Book');
      add('直接签约', 'Sign');
    }

    return (
      <>
        <RoomBrief
          actions={
            <SummaryActions
              name="房间"
              view={can(id, 'room:view') ? () => go('房间详情') : null}
              edit={
                can(id, 'room:view') && can(id, 'room:manage')
                  ? () => go('编辑房间')
                  : undefined
              }
            />
          }
          title={title}
          description={roomDescription}
        />
        <div>
          <Info label="挂牌月租">{rent}</Info>
          <Info label="房间状态">
            {free
              ? '可出租'
              : day.planDate
                ? day.planDate.slice(5) + ' 退房'
                : day.endDate?.slice(5) + ' 到期'}
          </Info>
          {!free && <Note>实际腾房后才可预订和签约。</Note>}
          <ActionGrid items={items} />
        </div>
        {visits.map((v) => (
          <ListRow
            key={v.id}
            icon="Visit"
            title={title}
            tail="带看"
            description={
              v.contactName +
              ' · ' +
              localTime(v.startsAt).slice(5).replace('T', ' ')
            }
            onClick={() => go('带看详情', v)}
          />
        ))}
      </>
    );
  }
  if (tab === '带看详情' || tab === '预订详情') {
    if (!person) return <Note>记录已变化，请重新选择。</Note>;
    if (visit && manage) {
      add('带看跟进', 'History');
      if (free) {
        add('转为预订', 'Book', () => go('新增预订'));
        add('直接签约', 'Sign');
      }
    } else if (booking && manage) {
      if (day.signing === 'BOOKING_ONLY') add('办理签约', 'Sign');
    }
    add('房间详情', 'Door');
    if (manage && visit) add('结束带看', 'Check', () => setConfirm('结束带看'));
    if (manage && booking) {
      if (!booking.depositAmount || can(id, 'payment:refund'))
        add('取消预订', 'Cancel', () => setConfirm('取消预订'));
      add('到期处理', 'ClockCircle', () => setConfirm('到期处理'));
      add('办理记录', 'History');
    }
    const details = visit
      ? [
          ['手机号', visit.phone],
          ['带看时间', localTime(visit.startsAt).replace('T', ' ')],
          ['带看地点', title],
          [
            '详细地址',
            address || (choices.isLoading ? '读取中…' : '未登记地址'),
          ],
          ['跟进记录', visit.note],
        ]
      : [
          ['手机号', booking.phone],
          ['预计入住', booking.checkInDate],
          ['预订房型', roomSpec(profile)],
          ['实收定金', money(booking.depositAmount ?? 0)],
          ['预订备注', booking.note],
        ];
    return (
      <div>
        <DetailSummary
          actions={
            <SummaryActions
              name={visit ? '带看' : '预订'}
              edit={
                manage ? () => go(visit ? '修改带看' : '修改预订') : undefined
              }
              view={
                <div>
                  <Info label="房间">{title}</Info>
                  <Info label="联系人">{person.contactName}</Info>
                  {details.map(
                    ([k, v]) =>
                      v && (
                        <Info key={k} label={k}>
                          {v}
                        </Info>
                      ),
                  )}
                  <Info label="挂牌月租">{rent}</Info>
                </div>
              }
            />
          }
          kind="prospect"
          title={person.contactName}
          description={title}
          icon={visit ? 'Visit' : 'Book'}
          tag={
            <Tag tone={visit ? 'info' : 'purple'}>
              {visit ? '待带看' : '已预订'}
            </Tag>
          }
        >
          {details.map(
            ([k, v]) =>
              v && (
                <Flex
                  align="center"
                  justify="space-between"
                  data-summary-row=""
                  key={k}
                >
                  {k}
                  <b>{v}</b>
                </Flex>
              ),
          )}
          <Flex
            align="center"
            justify="space-between"
            className="tw:pt-md tw:border-t tw:border-inverse/22"
          >
            <span>挂牌月租</span>
            <b className="tw:text-section-title">{rent}</b>
          </Flex>
        </DetailSummary>
        <ActionGrid items={items} />
        <OperationError error={save.error} />
        {confirm && (
          <ConfirmationDialog
            label={lapse ? '到期未签约' : confirm}
            subject={
              title +
              ' · ' +
              (lapse
                ? booking.checkInDate +
                  ' 入住日结束时仍未签约，系统将自动释放房间' +
                  (booking.depositAmount
                    ? '并留存定金 ' + money(booking.depositAmount)
                    : '') +
                  '。'
                : person.contactName +
                  (booking?.depositAmount
                    ? ' · 请确认已通过' +
                      methods[booking.depositMethod] +
                      '原路退还定金 ' +
                      money(booking.depositAmount)
                    : ''))
            }
            action={lapse ? '我知道了' : '确认' + confirm}
            onClose={() => setConfirm(undefined)}
            onConfirm={release}
            busy={save.isPending}
          />
        )}
      </div>
    );
  }
  if (tab === '办理记录')
    return (
      <div>
        <Info label="登记预订">
          {localTime(booking.createdAt).replace('T', ' ')}
        </Info>
        {booking.depositPaidAt && (
          <Info label="实收定金">
            {money(booking.depositAmount)} · {methods[booking.depositMethod]}
          </Info>
        )}
        <OperationError error={history.error} />
        {history.data?.map((event) => (
          <Info
            label={event.action === 'booking.change' ? '修改预订' : '退还定金'}
            key={event.id}
          >
            {localTime(event.createdAt).replace('T', ' ')}
          </Info>
        ))}
      </div>
    );
  const follow = tab === '带看跟进';
  const others = visits.filter((v) => v.id !== visit?.id);
  return (
    <>
      <FormStack
        hidden={!!draft}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (tab === '新增预订') review(data);
          else save.mutate(data);
        }}
      >
        {follow ? (
          <div className="tw:bg-prospect tw:rounded-card tw:text-inverse tw:p-card-pad">
            <h3>{visit.contactName}</h3>
            <small className="tw:text-inverse/85">{title}</small>
          </div>
        ) : reserve ? (
          <InfoPanel>
            <h3>{title}</h3>
            <Info label="房型">{roomSpec(profile)}</Info>
            <Info label="挂牌月租">{rent}</Info>
          </InfoPanel>
        ) : (
          <Note>
            {title}
            {!free && ' · 在租，请与在租租客确认时间。'}
          </Note>
        )}
        {follow ? (
          <>
            <FormItem label="意向">
              <Choice
                label="意向"
                name="intent"
                defaultValue={visit.note?.split(' · ')[0] || '有意向'}
                options={[
                  ...['有意向', '考虑中', '无意向'].map((v) => ({
                    value: v,
                    label: v,
                  })),
                ]}
              />
            </FormItem>
            <TextInput
              multiline
              label="反馈与后续安排"
              name="note"
              maxLength={490}
              defaultValue={visit.note?.split(' · ').slice(1).join(' · ')}
            />
          </>
        ) : (
          <>
            {!reserve && !!others.length && (
              <Note>
                已约时段 ·{' '}
                {others
                  .map((v) => localTime(v.startsAt).replace('T', ' '))
                  .join('、')}
              </Note>
            )}
            <TextInput
              label={reserve ? '联系人' : '意向租客'}
              name="name"
              required
              maxLength={100}
              defaultValue={person?.contactName}
            />
            <TextInput
              label="手机号"
              type="tel"
              placeholder="11 位手机号"
              name="phone"
              pattern="1[0-9]{10}"
              required
              defaultValue={person?.phone}
            />
            {reserve ? (
              <>
                <FormItem label="预计入住">
                  <DateField
                    label="预计入住"
                    name="date"
                    required
                    min={today}
                    defaultValue={booking?.checkInDate ?? shiftDay(today, 6)}
                  />
                </FormItem>
                {booking ? (
                  <Info label="已收定金">
                    {money(booking.depositAmount ?? 0)}
                  </Info>
                ) : (
                  <TextInput
                    label="应收定金（元）"
                    name="amount"
                    required
                    type="number"
                    min="0"
                    max={can(id, 'payment:collect') ? 9999999999.99 : 0}
                    defaultValue="0"
                    step="0.01"
                  />
                )}
                <TextInput
                  multiline
                  rows={2}
                  label="预订备注"
                  name="note"
                  maxLength={500}
                  defaultValue={booking?.note ?? ''}
                />
              </>
            ) : (
              <FormItem label="带看时间">
                <DateField
                  label="带看时间"
                  name="time"
                  withTime
                  presets={['09:00', '10:30', '14:00', '16:30']}
                  required
                  defaultValue={
                    visit
                      ? localTime(visit.startsAt)
                      : (localTime(new Date().toISOString()) >= today + 'T14:00'
                          ? shiftDay(today, 1)
                          : today) + 'T14:00'
                  }
                />
              </FormItem>
            )}
          </>
        )}
        <div data-drawer-footer className={formFooterClasses}>
          <Button type="submit" disabled={save.isPending}>
            {follow
              ? '保存跟进'
              : reserve
                ? booking
                  ? '保存预订'
                  : '核对预订'
                : '保存安排'}
          </Button>
        </div>
      </FormStack>
      {draft && (
        <FormStack
          onSubmit={(e) => {
            e.preventDefault();
            draft.set('method', read(new FormData(e.currentTarget), 'method'));
            save.mutate(draft);
          }}
        >
          <RoomBrief
            title={title}
            description={roomDescription + ' · 挂牌月租 ' + rent}
          />
          <div>
            {[
              ['联系人', 'name'],
              ['手机号', 'phone'],
              ['预计入住', 'date'],
              ['预订备注', 'note'],
            ].map(([k, n]) => (
              <Info key={n} label={k}>
                {read(draft, n) || '—'}
              </Info>
            ))}
            <Info label="应收定金">{money(Number(draft.get('amount')))}</Info>
          </div>
          {Number(draft.get('amount')) > 0 && (
            <PaymentMethodField label="收款方式" />
          )}
          <div data-drawer-footer className={formFooterClasses}>
            <Button
              type="button"
              appearance="link"
              onClick={() => review(undefined)}
              disabled={save.isPending}
            >
              返回修改
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {Number(draft.get('amount')) > 0
                ? '确认已收定金并预订'
                : '确认预订'}
            </Button>
          </div>
        </FormStack>
      )}
      <OperationError error={save.error} />
    </>
  );
}
