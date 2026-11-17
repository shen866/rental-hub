import {
  Room,
  RoomMaintenanceStatus,
  RoomRentalStatus,
  RoomStatus,
} from '../entities/room.entity';

/** 出租与维护相互独立；影响出租的工单不改变租客占用事实。 */
export function presentRoom(room: Room, renovatingRoomIds: string[] = []) {
  return {
    ...room,
    rentalStatus:
      room.status === RoomStatus.OCCUPIED
        ? RoomRentalStatus.RENTED
        : RoomRentalStatus.UNRENTED,
    maintenanceStatus: renovatingRoomIds.includes(room.id)
      ? RoomMaintenanceStatus.MAINTENANCE
      : RoomMaintenanceStatus.NONE,
  };
}
