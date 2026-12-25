import type { EntityManager } from 'typeorm';
import { Apartment } from '../entities/apartment.entity';
import { Room, RoomStatus } from '../entities/room.entity';

export async function lockApartmentForRead(
  manager: EntityManager,
  apartmentId: string,
) {
  // 公寓概览是只读视图，先在底表锁住档案和经营关系。
  await manager.query('SELECT id FROM apartments WHERE id=$1 FOR SHARE', [
    apartmentId,
  ]);
  await manager.query(
    'SELECT "apartmentId" FROM apartment_management WHERE "apartmentId"=$1 FOR SHARE',
    [apartmentId],
  );
  return manager.getRepository(Apartment).findOneBy({ id: apartmentId });
}

export function roomWithApartment(
  manager: Pick<EntityManager, 'getRepository'>,
  id: string,
) {
  return manager
    .getRepository(Room)
    .findOne({ where: { id }, relations: { apartment: true } });
}

export function lockTransferRoom(manager: EntityManager, id: string) {
  return manager.findOne(Room, {
    where: { id },
    select: { id: true },
    lock: { mode: 'pessimistic_write' },
  });
}

export async function pendingMoveIn(manager: EntityManager, id: string) {
  return (
    (await manager.findOneBy(Room, { id }))?.status ===
    RoomStatus.PENDING_MOVE_IN
  );
}
