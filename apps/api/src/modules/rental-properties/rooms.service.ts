import { Injectable } from '@nestjs/common';
import {
  Raw,
  EntityManager,
  FindOptionsWhere,
  ILike,
  IsNull,
  Not,
} from 'typeorm';
import { startOfDay } from '../../common/utils/date.util';
import { paginate, resolvePagination } from '../../common/utils/paginate';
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
    const periodBlockedRooms = query.availableFrom
      ? await this.workOrderAvailability.blockedRoomIds(
          startOfDay(query.availableFrom).toDate(),
          startOfDay(query.availableTo ?? query.availableFrom).toDate(),
        )
      : [];
    const where: FindOptionsWhere<Room>[] = [
      { importBatchId: IsNull() },
      { managedAt: Not(IsNull()) },
    ].map((visibility) => ({
      ...visibility,
      ...(query.availableFrom
        ? {
            apartment: { canRent: true },
            id: Raw<string>(
              (id) =>
                `NOT EXISTS (SELECT 1 FROM (${openBookingsSql}) booked WHERE booked."roomId" = ${id}) AND NOT EXISTS (SELECT FROM lease_transfer_plans p WHERE p."targetRoomId"=${id})` +
                (periodBlockedRooms.length
                  ? ` AND ${id} NOT IN (:...periodBlockedRooms)`
                  : ''),
              { periodBlockedRooms },
            ),
          }
        : {}),
      ...(query.apartmentId ? { apartmentId: query.apartmentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.keyword ? { roomNo: ILike(`%${query.keyword}%`) } : {}),
    }));
    const result = await paginate(
      this.roomsRepository,
      {
        where,
        relations: { apartment: true },
        order: { createdAt: 'DESC', id: 'ASC' },
      },
      query.page,
      query.pageSize,
    );
    const blockedIds = await this.workOrderAvailability.blockedRoomIds();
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
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    const qb = (manager?.getRepository(Room) ?? this.roomsRepository)
      .createQueryBuilder('room')
      .innerJoinAndSelect('room.apartment', 'apartment')
      .where('(room."importBatchId" IS NULL OR room."managedAt" IS NOT NULL)')
      .orderBy('room.createdAt', 'DESC')
      .addOrderBy('room.roomNo', 'ASC')
      .addOrderBy('room.id', 'ASC');
    if (query.roomId)
      qb.andWhere('room.id = :roomId', { roomId: query.roomId });
    if (query.apartmentId)
      qb.andWhere('room."apartmentId" = :apartmentId', {
        apartmentId: query.apartmentId,
      });
    if (query.status)
      qb.andWhere('room.status = :status', { status: query.status });
    if (query.keyword)
      qb.andWhere('room."roomNo" ILIKE :roomNo', {
        roomNo: `%${query.keyword}%`,
      });
    const blockedIds = await this.workOrderAvailability.blockedRoomIds(
      query.availableFrom
        ? startOfDay(query.availableFrom).toDate()
        : undefined,
      query.availableTo
        ? startOfDay(query.availableTo).toDate()
        : query.availableFrom
          ? startOfDay(query.availableFrom).toDate()
          : undefined,
      manager,
    );
    if (query.availableFrom)
      qb.andWhere(
        `NOT EXISTS (SELECT 1 FROM (${openBookingsSql}) booked WHERE booked."roomId"=room.id ${query.bookingId ? 'AND booked.id <> :bookingId' : ''})`,
        {
          bookingId: query.bookingId,
        },
      );
    if (query.availableFrom)
      qb.andWhere(
        'NOT EXISTS (SELECT FROM lease_transfer_plans p WHERE p."targetRoomId"=room.id AND p."leaseId" IS DISTINCT FROM CAST(:transfer AS uuid))',
        { transfer: query.transferLeaseId ?? null },
      );
    if (query.availableFrom) qb.andWhere('apartment."canRent"');
    if (query.availableFrom && blockedIds.length)
      qb.andWhere('room.id NOT IN (:...blockedIds)', { blockedIds });
    const [rooms, total] = await qb.skip(skip).take(take).getManyAndCount();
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
