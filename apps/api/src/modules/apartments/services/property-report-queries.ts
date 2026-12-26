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
