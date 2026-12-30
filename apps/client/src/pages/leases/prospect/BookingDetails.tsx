import { bookingsControllerRemove } from '@rental-hub/api-client';
import { DeleteRecord } from '../../../components/business';
import {
  bookingsControllerClose,
  bookingsControllerRefund,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useScope } from '../../../auth/useScope';
import { methods, OperationError } from '../../../components/business';
import {
  ActionGrid,
  ConfirmationDialog,
  Note,
  Tag,
  useDrawerBusy,
  type Action,
} from '../../../components/ui';
import { money } from '../../../lib/money';
import { roomSpec } from '../../rooms/roomFacts';
import {
  type ProspectProps,
  useProspectRoom,
  prospectAction,
} from './prospectData';
import { ProspectSummary } from './ProspectSummary';

/** 展示预订信息，取消时按实收定金决定是否退款。 */
export function BookingDetails({
  room,
  profile,
  booking,
  go,
  finish,
  close,
}: Pick<
  ProspectProps,
  'room' | 'profile' | 'booking' | 'go' | 'finish' | 'close'
>) {
  const { can, scope } = useScope();
  const { title, rent } = useProspectRoom(room, profile);
  const id = room.apartmentId;
  const manage = can(id, 'lease:manage');

  const [confirm, setConfirm] = useState<'cancel' | 'expire'>();
  const lapse = confirm === 'expire';
  const save = useMutation({
    mutationFn: async () => {
      const { request: r } = await scope.enter(id);
      if (booking.depositAmount)
        await bookingsControllerRefund(
          booking.id,
          { revision: booking.revision, amount: booking.depositAmount },
          r,
        );
      else await bookingsControllerClose(booking.id, r);
      return '预订已取消';
    },
    onSuccess: finish,
  });
  useDrawerBusy(save.isPending);

  function release() {
    setConfirm(undefined);
    if (!lapse) save.mutate();
  }
  if (!booking) return <Note>记录已变化，请重新选择。</Note>;
  const items: Action[] = [];
  if (manage && room.days[0].signing === 'BOOKING_ONLY')
    items.push(
      prospectAction('bookingSign', '办理签约', 'Sign', () =>
        go('bookingSign'),
      ),
    );
  items.push(
    prospectAction('roomDetails', '房间详情', 'Door', () => go('roomDetails')),
  );
  if (manage) {
    if (!booking.depositAmount || can(id, 'payment:refund'))
      items.push(
        prospectAction('cancel', '取消预订', 'Cancel', () =>
          setConfirm('cancel'),
        ),
      );
    items.push(
      prospectAction('expire', '到期处理', 'ClockCircle', () =>
        setConfirm('expire'),
      ),
      prospectAction('bookingHistory', '办理记录', 'History', () =>
        go('bookingHistory'),
      ),
    );
  }
  const details = [
    ['手机号', booking.phone],
    ['预计入住', booking.checkInDate],
    ['预订房型', roomSpec(profile)],
    ['实收定金', money(booking.depositAmount ?? 0)],
    ['预订备注', booking.note],
  ];
  return (
    <div>
      <ProspectSummary
        name="预订"
        icon="Book"
        tag={<Tag tone="purple">已预订</Tag>}
        edit={manage ? () => go('editBooking') : undefined}
        title={title}
        contactName={booking.contactName}
        details={details}
        rent={rent}
      />
      <ActionGrid items={items}>
        {' '}
        <DeleteRecord
          trigger="grid"
          apartmentId={id}
          title="删除预订"
          subject={
            room.roomNo +
            ' · ' +
            booking.contactName +
            ' · ' +
            booking.checkInDate
          }
          target={booking.id}
          disabled={save.isPending}
          impact="将清除预订记录，不会实际退还定金。需要退款时请办理取消预订。"
          remove={(r) => bookingsControllerRemove(booking.id, r)}
          done={close}
        />
      </ActionGrid>
      <OperationError error={save.error} />
      {confirm && (
        <ConfirmationDialog
          danger={!lapse}
          label={lapse ? '到期未签约' : '取消预订'}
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
              : booking.contactName +
                (booking?.depositAmount
                  ? ' · 请确认已通过' +
                    methods[booking.depositMethod] +
                    '原路退还定金 ' +
                    money(booking.depositAmount)
                  : ''))
          }
          action={lapse ? '我知道了' : '确认取消预订'}
          onClose={() => setConfirm(undefined)}
          onConfirm={release}
          busy={save.isPending}
        />
      )}
    </div>
  );
}
