import { EntityManager } from 'typeorm';
import { Meter } from '../../apartments/entities/meter.entity';
import { Bill } from '../entities/bill.entity';

/** 涉及读数与账单的事务统一按表计 ID 排序加锁，再锁账单。 */
export async function lockRoomMeters(manager: EntityManager, roomId: string) {
  await manager.getRepository(Meter).find({
    where: { roomId },
    order: { id: 'ASC' },
    lock: { mode: 'pessimistic_write' },
  });
}

export async function lockBillMeters(manager: EntityManager, billId: string) {
  const bill = await manager
    .getRepository(Bill)
    .findOne({ where: { id: billId }, relations: { lease: true } });
  if (bill?.lease?.roomId) await lockRoomMeters(manager, bill.lease.roomId);
}
