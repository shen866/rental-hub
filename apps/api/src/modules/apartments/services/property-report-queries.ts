import { Any, In, EntityManager } from 'typeorm';
import { Apartment } from '../entities/apartment.entity';
import { Room } from '../entities/room.entity';
import { MeterReading } from '../entities/meter-reading.entity';

export function reportingRooms(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
  roomId?: string,
) {
  return manager.getRepository(Room).find({
    select: {
      id: true,
      apartmentId: true,
      importBatchId: true,
      managedAt: true,
      status: true,
      createdAt: true,
      shareRatio: !!roomId,
    },
    where: { apartmentId: Any(ids), ...(roomId ? { id: roomId } : {}) },
  });
}

export function reportingRoom(
  manager: Pick<EntityManager, 'getRepository'>,
  id: string,
) {
  return manager.getRepository(Room).findOne({ where: { id } });
}

export function reportingApartment(
  manager: Pick<EntityManager, 'getRepository'>,
  id: string,
) {
  return manager.getRepository(Apartment).findOne({ where: { id } });
}

export function reportingApartments(
  manager: Pick<EntityManager, 'getRepository'>,
  ids?: string[],
) {
  return manager
    .getRepository(Apartment)
    .find(ids ? { where: { id: In(ids) } } : undefined);
}

export function requireApartment(manager: EntityManager, id: string) {
  return manager.findOneByOrFail(Apartment, { id });
}

export function roomsForExport(manager: EntityManager, apartments: string[]) {
  return manager.find(Room, {
    where: { apartmentId: In(apartments) },
    order: { apartmentId: 'ASC', roomNo: 'ASC' },
  });
}

export function latestReadingsForExport(
  manager: EntityManager,
  leaseIds: string[],
  today: string,
) {
  return manager
    .getRepository(MeterReading)
    .createQueryBuilder('r')
    .innerJoinAndSelect('r.meter', 'meter')
    .where('r.leaseId IN (:...leaseIds)', {
      leaseIds: leaseIds.length ? leaseIds : [null],
    })
    .innerJoin('r.lease', 'readingLease')
    .andWhere('r.month <= GREATEST(:today, readingLease.startDate)', { today })
    .distinctOn(['r.leaseId', 'meter.type'])
    .orderBy('r.leaseId')
    .addOrderBy('meter.type')
    .addOrderBy('r.month', 'DESC')
    .addOrderBy('r.id', 'DESC')
    .getMany();
}

export type VacancyDay = {
  apartmentId: string;
  day: string;
  status: string | null;
  vacant: boolean;
  share: string | null;
};

/** 按经营日取当日房态、和分摊；未留存的历史区间返回未知。 */
export async function vacancyRows(
  ids: string[],
  roomId: string | undefined,
  start: Date,
  end: Date,
  today: Date,
  manager: Pick<EntityManager, 'query'>,
) {
  if (start > today) return [];
  return manager.query<VacancyDay[]>(
    `SELECT r."apartmentId",day::date::text AS day, h.status,h."shareRatio" AS share,
        (h.status='VACANT' OR (h.status='PENDING_MOVE_IN' AND day::date<h."handoverOn") OR
          (h.status='PENDING_MOVE_OUT' AND day::date>=h."handoverOn")) IS TRUE AS vacant
       FROM rooms r CROSS JOIN (
         SELECT $3::date + n AS day FROM generate_series(0,least($4::date-1,$5::date)-$3::date) n
       ) dates
       LEFT JOIN LATERAL (SELECT * FROM room_operating_history h WHERE h."roomId"=r.id AND h.since<=day::date ORDER BY since DESC LIMIT 1) h ON true
       WHERE r."apartmentId"=ANY($1::uuid[]) AND ($2::uuid IS NULL OR r.id=$2)
       AND day::date >= (r."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date
       AND (r."deletedAt" IS NULL OR day::date<(r."deletedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date)`,
    [
      ids,
      roomId ?? null,
      start.toISOString().slice(0, 10),
      end.toISOString().slice(0, 10),
      today.toISOString().slice(0, 10),
    ],
  );
}

export const cashRoomsSql = `SELECT id,"apartmentId","roomNo","deletedAt" FROM rooms`;
