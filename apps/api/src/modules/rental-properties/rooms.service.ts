import { Injectable } from '@nestjs/common';
import { Raw, EntityManager } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import {
  RoomRecordsService,
  ListRoomOptionsQueryDto,
  ListRoomsQueryDto,
  RoomOptionDto,
  presentRoom,
} from '../apartments';
import { Room } from '../apartments/entities/room.entity';
import { bookedRoomIds, openBookingsSql } from './open-bookings';

/** 房间列表和选房字典共享签约条件，预订转签、原换房改期只排除自己的预留。 */
function availableRoomSql(id: string) {
  return `NOT EXISTS (SELECT FROM (${openBookingsSql}) booked WHERE booked."roomId" = (${id})
      AND booked.id IS DISTINCT FROM CAST(:sourceBooking AS uuid))
    AND NOT EXISTS (SELECT FROM lease_transfer_plans p WHERE p."targetRoomId" = (${id})
      AND p."leaseId" IS DISTINCT FROM CAST(:sourceTransfer AS uuid))
    AND NOT EXISTS (SELECT FROM leases l WHERE l."roomId" = (${id}) AND l."deletedAt" IS NULL
      AND (l."occupiesRoom" OR EXISTS (SELECT FROM lease_import_handovers h
        WHERE h."leaseId"=l.id AND h."managementStatus"='STAGED' AND h.occupancy='在住')))
    AND EXISTS (SELECT FROM rooms unit JOIN apartment_overview a ON a.id=unit."apartmentId"
      JOIN master_leases m ON m.id=a."currentMasterLeaseId"
      WHERE unit.id = (${id}) AND unit.status='VACANT' AND a."canRent"
        AND CAST(:rentStart AS date)<=CAST(:rentEnd AS date)
        AND m."startDate"<=CAST(:rentStart AS date) AND m."endDate">=CAST(:rentEnd AS date))`;
}

function rentalPeriod(query: ListRoomOptionsQueryDto) {
  return {
    sourceBooking: query.bookingId ?? null,
    sourceTransfer: query.transferLeaseId ?? null,
    rentStart: query.availableFrom,
    rentEnd: query.availableTo ?? query.availableFrom,
  };
}

function rentableIds(query: ListRoomOptionsQueryDto, blockedIds: string[]) {
  if (!query.availableFrom) return undefined;
  return Raw<string>(
    (id) =>
      availableRoomSql(id) +
      (blockedIds.length ? ' AND ' + id + ' NOT IN (:...blockedIds)' : ''),
    { ...rentalPeriod(query), blockedIds },
  );
}

@Injectable()
export class RoomsService extends RoomRecordsService {
  /** 批量附加租务预订状态，保留房间原有展示字段。 */
  async withBookingFlags<T extends Pick<Room, 'id'>>(
    rooms: T[],
    manager = this.roomsRepository.manager,
  ) {
    const booked = await bookedRoomIds(
      manager,
      rooms.map((room) => room.id),
    );
    return rooms.map((room) => ({
      ...room,
      hasOpenBooking: booked.has(room.id),
    }));
  }
  override async getById(id: string): Promise<Room> {
    const [room] = await this.withBookingFlags([await super.getById(id)]);
    return room;
  }
  /** 分页返回出租与维护状态，签约选房时排除影响出租的未完成工单范围。 */
  async list(query: ListRoomsQueryDto): Promise<PaginatedResult<Room>> {
    const blockedIds = await this.workOrderAvailability.blockedRoomIds();
    const result = await this.managedRoomsPage(
      query,
      rentableIds(query, blockedIds),
    );
    return {
      ...result,
      items: await this.withBookingFlags(
        result.items.map((room) => presentRoom(room, blockedIds)),
      ),
    };
  }

  /** 返回签约与筛选使用的房间字典。 */
  async listOptions(
    query: ListRoomOptionsQueryDto,
    manager?: EntityManager,
  ): Promise<PaginatedResult<RoomOptionDto>> {
    const blockedIds = await this.workOrderAvailability.blockedRoomIds(manager);
    const [rooms, total] = await this.managedRoomOptions(
      query,
      rentableIds(query, blockedIds),
      manager,
    );
    return {
      total,
      items: (await this.withBookingFlags(rooms, manager)).map((room) => ({
        isRenovating: blockedIds.includes(room.id),
        hasOpenBooking: !!room.hasOpenBooking,
        id: room.id,
        roomNo: room.roomNo,
        status: room.status,
        apartmentId: room.apartmentId,
        apartmentName: room.apartment?.name ?? '',
        floor: room.floor ?? null,
        area: room.area ?? null,
        targetRent: room.targetRent ?? null,
      })),
    };
  }
}
