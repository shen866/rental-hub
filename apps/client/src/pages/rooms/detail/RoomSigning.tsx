import SignLease from '../../leases/SignLease';
import type { RoomPageProps } from './roomViews';

/** 签约只传递从当前入口带入的预订或带看联系人。 */
export function RoomSigning({
  room,
  today,
  booking,
  visit,
  close,
  back,
  finish,
}: RoomPageProps) {
  return (
    <SignLease
      room={room}
      today={today}
      contact={booking ?? visit}
      booking={booking}
      visitId={visit?.id}
      onClose={close}
      onBack={back}
      onSigned={() => void finish('签约成功')}
    />
  );
}
