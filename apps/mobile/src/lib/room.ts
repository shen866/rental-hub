import type { Room } from '@rental-hub/api-client';

const roomNumberCollator = new Intl.Collator('zh-CN', { numeric: true });

type RoomOrderFields = Pick<Room, 'id' | 'floor' | 'roomNo'>;

/** 按楼层和房号升序排列，未填写楼层的房间放在最后。 */
export function compareRoomsByFloorAndNumber(
  left: RoomOrderFields,
  right: RoomOrderFields,
) {
  const leftFloor = left.floor ?? Number.POSITIVE_INFINITY;
  const rightFloor = right.floor ?? Number.POSITIVE_INFINITY;
  if (leftFloor !== rightFloor) return leftFloor - rightFloor;
  return (
    roomNumberCollator.compare(left.roomNo, right.roomNo) ||
    left.roomNo.localeCompare(right.roomNo, 'zh-CN') ||
    left.id.localeCompare(right.id)
  );
}

/** 兼容只提供房间状态的旧记录。 */
export function isRoomRented(room: Room) {
  return (
    room.rentalStatus === 'RENTED' ||
    room.status === 'OCCUPIED' ||
    room.status === 'RESERVED'
  );
}
