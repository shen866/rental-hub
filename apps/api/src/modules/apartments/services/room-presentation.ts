import {
  Room,
  RoomMaintenanceStatus,
  RoomRentalStatus,
  RoomStatus,
} from '../entities/room.entity';

/** 出租与维护相互独立；施工不改变租客占用事实。 */
export function presentRoom(room: Room, renovatingRoomIds: string[] = []) {
  return {
    ...room,
    rentalStatus: [RoomStatus.OCCUPIED, RoomStatus.RESERVED].includes(
      room.status,
    )
      ? RoomRentalStatus.RENTED
      : RoomRentalStatus.UNRENTED,
    maintenanceStatus: renovatingRoomIds.includes(room.id)
      ? RoomMaintenanceStatus.MAINTENANCE
      : RoomMaintenanceStatus.NONE,
  };
}
