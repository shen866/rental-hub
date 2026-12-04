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

/** 兼容只提供房间状态的记录。 */
export function rentalStatusOf(room: Room) {
  if (room.rentalStatus) return room.rentalStatus;
  if (room.status === 'PENDING_MOVE_IN' || room.status === 'PENDING_MOVE_OUT')
    return room.status;
  return room.status === 'OCCUPIED' ? 'RENTED' : 'UNRENTED';
}

/** 维护优先恢复出租条件，有预订的房间进入签约跟进。 */
export function roomFocusStatus(
  room: Pick<Room, 'status' | 'maintenanceStatus' | 'hasOpenBooking'>,
) {
  if (room.maintenanceStatus === 'MAINTENANCE') return 'MAINTENANCE';
  if (room.hasOpenBooking) return 'BOOKED';
  return room.status;
}
