import type { Room, LeaseListItemResponseDto } from '@rental-hub/api-client';

export function roomLayout(room?: Room) {
  if (!room) return '';
  return (
    room.layout ||
    [
      room.bedroomCount != null && room.bedroomCount + '室',
      room.livingRoomCount != null && room.livingRoomCount + '厅',
      room.bathroomCount != null && room.bathroomCount + '卫',
    ]
      .filter(Boolean)
      .join('')
  );
}

export function roomSpec(room?: Room) {
  if (!room) return '';
  return [
    roomLayout(room),
    room.area != null && room.area + '㎡',
    room.direction && '朝' + room.direction,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const monthlyRents = (leases: LeaseListItemResponseDto[]) =>
  new Map(
    leases.map(
      (l) =>
        [
          l.id,
          l.rentAmount / { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[l.rentCycle],
        ] as const,
    ),
  );
