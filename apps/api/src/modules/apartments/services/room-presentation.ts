import {
  Room,
  RoomMaintenanceStatus,
  RoomRentalStatus,
  RoomStatus,
} from '../entities/room.entity';

const rentalStatusByRoomStatus: Record<RoomStatus, RoomRentalStatus> = {
  [RoomStatus.PENDING_START]: RoomRentalStatus.UNRENTED,
  [RoomStatus.VACANT]: RoomRentalStatus.UNRENTED,
  [RoomStatus.OCCUPIED]: RoomRentalStatus.RENTED,
  [RoomStatus.PENDING_MOVE_IN]: RoomRentalStatus.PENDING_MOVE_IN,
  [RoomStatus.PENDING_MOVE_OUT]: RoomRentalStatus.PENDING_MOVE_OUT,
  [RoomStatus.EXITED]: RoomRentalStatus.UNRENTED,
};

/** 出租与维护相互独立；影响出租的工单不改变租客占用事实。 */
export function presentRoom(room: Room, renovatingRoomIds: string[] = []) {
  return {
    ...room,
    rentalStatus: rentalStatusByRoomStatus[room.status],
    maintenanceStatus: renovatingRoomIds.includes(room.id)
      ? RoomMaintenanceStatus.MAINTENANCE
      : RoomMaintenanceStatus.NONE,
  };
}
