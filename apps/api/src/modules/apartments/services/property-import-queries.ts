import { EntityManager, Raw, In } from 'typeorm';
import { Room } from '../entities/room.entity';
import { Apartment } from '../entities/apartment.entity';

/** 与编号唯一索引使用相同的大小写匹配规则。 */
function byCode(manager: EntityManager, code: string) {
  return manager
    .getRepository(Apartment)
    .createQueryBuilder('a')
    .where('LOWER(a.code) = LOWER(:code)', { code });
}
export function findApartmentByCode(manager: EntityManager, code: string) {
  return byCode(manager, code).getOne();
}
export function requireApartmentByCode(manager: EntityManager, code: string) {
  return byCode(manager, code).getOneOrFail();
}
function byName(manager: EntityManager, name: string) {
  return manager
    .getRepository(Apartment)
    .createQueryBuilder('a')
    .where('LOWER(a.name) = LOWER(:name)', { name });
}
export function apartmentsNamed(manager: EntityManager, name: string) {
  return byName(manager, name).getMany();
}
export function findApartmentByName(manager: EntityManager, name: string) {
  return byName(manager, name).getOne();
}
export function apartmentsById(manager: EntityManager, ids: string[]) {
  return manager.getRepository(Apartment).findBy({ id: In(ids) });
}
export function selectedApartment(manager: EntityManager, id: string) {
  return manager.getRepository(Apartment).findOneByOrFail({ id });
}
export function apartmentNameCandidates(manager: EntityManager, name: string) {
  return manager.getRepository(Apartment).find({
    select: { id: true, name: true, address: true, code: true },
    where: {
      name: Raw((alias) => `LOWER(${alias}) = LOWER(:name)`, { name }),
    },
    take: 2,
  });
}

export async function apartmentLinkCandidates(
  manager: EntityManager,
  name?: string | null,
  code?: string | null,
) {
  const where = name
    ? { name: Raw((a) => 'LOWER(' + a + ')=LOWER(:name)', { name }) }
    : code
      ? { code: Raw((a) => 'LOWER(' + a + ')=LOWER(:code)', { code }) }
      : undefined;
  return where
    ? await manager.getRepository(Apartment).find({
        where,
        take: 2,
        select: {
          id: true,
          code: true,
          name: true,
          address: true,
          updatedAt: true,
          currentMasterLeaseId: true,
        },
      })
    : [];
}
export function roomLinkCandidates(
  manager: EntityManager,
  apartmentId: string,
  numbers: string[],
) {
  return manager.getRepository(Room).find({
    where: { apartmentId, roomNo: In(numbers) },
    select: { id: true, roomNo: true, status: true, updatedAt: true },
    order: { id: 'ASC' },
  });
}
export function roomByNumber(
  manager: EntityManager,
  apartmentId: string,
  roomNo: string,
) {
  return manager.getRepository(Room).findOneBy({ apartmentId, roomNo });
}
export function lockImportedRoom(manager: EntityManager, id: string) {
  return manager
    .getRepository(Room)
    .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
}
