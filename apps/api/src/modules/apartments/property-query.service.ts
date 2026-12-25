import { paginate } from '../../common/utils/paginate';
import { Injectable } from '@nestjs/common';
import {
  ILike,
  IsNull,
  EntityManager,
  In,
  Not,
  LessThanOrEqual,
} from 'typeorm';
import { Room, RoomStatus } from './entities/room.entity';
import { Apartment, ApartmentStatus } from './entities/apartment.entity';

const projection = { id: true, roomNo: true, targetRent: true };
function visibleRooms(apartmentId: string) {
  return [
    { apartmentId, importBatchId: IsNull() },
    { apartmentId, managedAt: Not(IsNull()) },
  ];
}

@Injectable()
export class PropertyQueryService {
  roomsInApartment(
    manager: EntityManager,
    apartmentId: string,
    roomIds: string[],
  ) {
    return manager
      .getRepository(Room)
      .find({ where: { id: In(roomIds), apartmentId } });
  }
  apartmentSummary(manager: EntityManager, id: string) {
    return manager.getRepository(Apartment).findOneOrFail({
      where: { id },
      select: { address: true, status: true },
    });
  }
  /** 仅统计已纳入管理的房间，范围与房间列表一致。 */
  roomCounts(manager: EntityManager) {
    const query = manager
      .getRepository(Room)
      .createQueryBuilder('room')
      .select('room.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .where('(room."importBatchId" IS NULL OR room."managedAt" IS NOT NULL)')
      .groupBy('room.status');
    return query.getRawMany<{ status: RoomStatus; count: number }>();
  }

  vacantSince(manager: EntityManager, cutoff: Date) {
    return manager.getRepository(Room).find({
      where: {
        apartment: { status: Not(ApartmentStatus.CLOSED) },
        status: RoomStatus.VACANT,
        vacantSince: LessThanOrEqual(cutoff),
      },
      relations: { apartment: true },
    });
  }

  listings(
    manager: EntityManager,
    apartmentId: string,
    query: { keyword?: string; page?: number; pageSize?: number },
  ) {
    const where = visibleRooms(apartmentId).map((condition) => ({
      ...condition,
      ...(query.keyword ? { roomNo: ILike('%' + query.keyword + '%') } : {}),
    }));
    return paginate(
      manager.getRepository(Room),
      { where, select: projection, order: { roomNo: 'ASC', id: 'ASC' } },
      query.page,
      query.pageSize,
    );
  }
  listing(manager: EntityManager, apartmentId: string, id: string) {
    return manager.findOne(Room, {
      select: projection,
      where: visibleRooms(apartmentId).map((condition) => ({
        ...condition,
        id,
      })),
    });
  }
  lockListings(manager: EntityManager, apartmentId: string, ids: string[]) {
    return manager.find(Room, {
      select: { ...projection, layout: true, direction: true, area: true },
      where: visibleRooms(apartmentId).map((condition) => ({
        ...condition,
        id: In(ids),
      })),
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }
}
