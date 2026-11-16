import type { Room } from '@rental-hub/api-client';

export const DEFAULT_ROOM_LAYOUT = '其他';

/** 兼容只提供房间状态的旧记录。 */
export function isRoomRented(room: Room) {
  return (
    room.rentalStatus === 'RENTED' ||
    room.status === 'OCCUPIED' ||
    room.status === 'RESERVED'
  );
}
