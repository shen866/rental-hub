import { EntityManager, DeepPartial } from 'typeorm';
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
    .update({ checkoutId }, { reversedAt: new Date() });
}
