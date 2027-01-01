import { In, type EntityManager } from 'typeorm';
import { Lease } from '../entities/lease.entity';

/** 只锁租约主行。调用方在同一事务内判断状态、处理缺失或重放，再按需读取关联。 */
export function lockLeaseRow(manager: EntityManager, id: string) {
  return manager
    .getRepository(Lease)
    .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
}

/** PostgreSQL 不允许对外连接的可空侧加锁，关联读取须与主行锁分开。 */
export function leaseWithBillingTerms(manager: EntityManager, id: string) {
  return manager.getRepository(Lease).findOne({
    where: { id },
    relations: { fees: true, room: { apartment: true } },
  });
}

export function requireLeaseLocation(manager: EntityManager, id: string) {
  return manager
    .getRepository(Lease)
    .findOneOrFail({ where: { id }, relations: { room: { apartment: true } } });
}

/** 按原合同批量查找已换出记录，避免按房号或备注猜测交接类型。 */
export async function transferredLeaseIds(
  manager: EntityManager,
  ids: string[],
) {
  if (!ids.length) return new Set<string>();
  const successors = await manager.getRepository(Lease).find({
    select: { transferFromLeaseId: true },
    where: { transferFromLeaseId: In(ids) },
  });
  return new Set(
    successors.flatMap((row) =>
      row.transferFromLeaseId ? [row.transferFromLeaseId] : [],
    ),
  );
}

export function leaseById(
  manager: Pick<EntityManager, 'getRepository'>,
  id: string,
) {
  return manager.getRepository(Lease).findOneBy({ id });
}
export function leaseExists(manager: EntityManager, id: string) {
  return manager.getRepository(Lease).existsBy({ id });
}

export function requireLockedLease(manager: EntityManager, id: string) {
  return manager
    .getRepository(Lease)
    .findOneOrFail({ where: { id }, lock: { mode: 'pessimistic_write' } });
}
