import type { LeaseListItemResponseDto } from '@rental-hub/api-client';

type CheckoutLease = Pick<
  LeaseListItemResponseDto,
  'canSettle' | 'startDate' | 'plannedTransferDate' | 'plannedTransferRoomId'
>;

/** 列表和详情共用退房资格。未来的退房预约须在详情确认取消后才能提前交还。 */
export function canStartCheckout(
  lease: CheckoutLease,
  today: string,
  manage: boolean,
) {
  return (
    manage &&
    lease.canSettle &&
    !lease.plannedTransferDate &&
    !lease.plannedTransferRoomId &&
    lease.startDate.slice(0, 10) <= today
  );
}

export function bookingSubject(
  apartment: string,
  name: string,
  room: string | null,
  contact: string | null,
) {
  const prefix = name + ' · ';
  return [
    apartment,
    room?.startsWith(prefix) ? room.slice(prefix.length) : room,
    contact,
  ]
    .filter(Boolean)
    .join(' · ');
}
