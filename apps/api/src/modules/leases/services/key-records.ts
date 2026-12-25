import { Lease } from '../entities/lease.entity';
import { EntityManager, DeepPartial, In } from 'typeorm';
import { KeyRecord } from '../entities/key-record.entity';
export function recordKeyHandover(
  manager: EntityManager,
  record: DeepPartial<KeyRecord>,
) {
  return manager.getRepository(KeyRecord).save(record);
}
export function linkKeyBill(
  manager: EntityManager,
  id: string,
  billId: string,
) {
  return manager.getRepository(KeyRecord).update(id, { billId });
}
export async function reverseKeyHandover(
  manager: EntityManager,
  checkoutId: string,
) {
  await manager
    .getRepository(KeyRecord)
    .update({ checkoutId }, { reversedAt: () => 'CURRENT_TIMESTAMP' });
}

export function keyHistory(manager: EntityManager, leaseId: string) {
  return manager
    .getRepository(KeyRecord)
    .find({ where: { leaseId }, order: { createdAt: 'DESC', id: 'DESC' } });
}
export function keyRecordById(manager: EntityManager, id: string) {
  return manager.getRepository(KeyRecord).findOneBy({ id });
}

export async function issuedKeyDepositIds(
  manager: EntityManager,
  depositIds: string[],
) {
  if (!depositIds.length) return new Set<string>();
  const rows = await manager.getRepository(KeyRecord).find({
    select: { depositId: true },
    where: { depositId: In(depositIds) },
  });
  return new Set(rows.map((row) => row.depositId));
}
export async function keyImportHandover(manager: EntityManager, id: string) {
  const lease = await manager.findOne(Lease, {
    where: { id },
    select: { id: true, importHandover: true },
  });
  return lease?.importHandover;
}
