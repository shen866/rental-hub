import { EntityManager, In, Not, IsNull, Like } from 'typeorm';
import { Lease } from '../entities/lease.entity';
import { LEASE_REF_PREFIX } from './lease-ref';
/** 按系统生成的编号定位已迁入租约 */
export async function importedLeaseByRef(
  manager: EntityManager,
  leaseRef: string,
  lock = false,
): Promise<Lease | null> {
  const where = {
    ref: leaseRef,
    importHandover: Not(IsNull()),
  };
  if (!lock)
    return manager.getRepository(Lease).findOne({
      where,
      relations: { room: { apartment: true }, fees: true },
    });
  // FOR UPDATE 不能施加于外连接的可空侧（room/fees 为 LEFT JOIN）：
  // 先锁主行，再在同一事务内按主键补关联（事务内快照一致）
  const locked = await manager.getRepository(Lease).findOne({
    where,
    lock: { mode: 'pessimistic_write' },
  });
  if (!locked) return null;
  return manager.getRepository(Lease).findOne({
    where: { id: locked.id },
    relations: { room: { apartment: true }, fees: true },
  });
}

/** 已占用编号集合：租约编号列已统一承载系统与迁入编号，扫描 ZL 形态参与取号 */
export async function allocatedLeaseRefs(manager: EntityManager) {
  const leases = await manager.getRepository(Lease).find({
    where: {
      ref: Like(LEASE_REF_PREFIX + '%'),
    },
    select: { id: true, ref: true },
  });
  return leases.map((lease) => lease.ref);
}

export function leaseLinkCandidates(manager: EntityManager, roomIds: string[]) {
  return manager.getRepository(Lease).find({
    where: { roomId: In(roomIds) },
    select: {
      id: true,
      roomId: true,
      tenantId: true,
      status: true,
      updatedAt: true,
    },
    order: { id: 'ASC' },
  });
}
export function leaseStatesByRef(
  manager: Pick<EntityManager, 'getRepository'>,
  refs: string[],
) {
  return manager
    .getRepository(Lease)
    .find({ select: { ref: true, status: true }, where: { ref: In(refs) } });
}
export function roomLeaseHistory(manager: EntityManager, roomId: string) {
  return manager.getRepository(Lease).find({ where: { roomId } });
}
export function locatedLeaseByRef(manager: EntityManager, ref: string) {
  return manager
    .getRepository(Lease)
    .findOne({ where: { ref }, relations: { room: { apartment: true } } });
}
export function locatedLeasesByRef(manager: EntityManager, refs: string[]) {
  return manager.find(Lease, {
    where: { ref: In(refs) },
    relations: { room: { apartment: true } },
  });
}
