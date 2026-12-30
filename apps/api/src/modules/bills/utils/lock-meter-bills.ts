import { EntityManager } from 'typeorm';
import { lockRoomMeters } from '../../apartments';
import { Bill } from '../entities/bill.entity';

export async function lockBillMeters(manager: EntityManager, billId: string) {
  const bill = await manager
    .getRepository(Bill)
    .findOne({ where: { id: billId }, relations: { lease: true } });
  if (bill?.lease?.roomId) await lockRoomMeters(manager, bill.lease.roomId);
}
