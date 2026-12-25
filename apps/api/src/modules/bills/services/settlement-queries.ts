import {
  EntityManager,
  EntityNotFoundError,
  In,
  LessThanOrEqual,
  Not,
} from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';

/** 历史验收记录允许部分账单已不可见，按调用方保存的顺序回填。 */
export function visibleSettlementBills(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
) {
  return manager.getRepository(Bill).find({ where: { id: In(ids) } });
}

/** 收退前后都在原事务内一次读取整组，任何一单缺失都终止结算。 */
export async function requireSettlementBills(
  manager: EntityManager,
  ids: string[],
) {
  const bills = new Map<string, Bill>();
  if (!ids.length) return bills;
  const rows = await manager
    .getRepository(Bill)
    .findBy({ id: In([...new Set(ids)]) });
  for (const row of rows) bills.set(row.id, row);
  for (const id of ids)
    if (!bills.has(id)) throw new EntityNotFoundError(Bill, { id });
  return bills;
}

export function checkoutReceivables(manager: EntityManager, leaseId: string) {
  return manager.getRepository(Bill).find({
    order: { dueDate: 'ASC', ref: 'ASC' },
    where: {
      leaseId,
      category: Not(BillCategory.DEPOSIT),
      source: In([
        BillSource.HISTORY,
        BillSource.INITIAL,
        BillSource.PERIODIC,
        BillSource.EXTRA,
        BillSource.WORK_ORDER,
      ]),
      status: In([BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING]),
    },
  });
}
export function rentSettlementBills(manager: EntityManager, leaseId: string) {
  return manager.getRepository(Bill).find({
    where: {
      leaseId,
      status: Not(In([BillStatus.VOID, BillStatus.WRITTEN_OFF])),
    },

    order: { billingCycleStart: 'ASC' },
  });
}
export function lastContractRent(
  manager: EntityManager,
  leaseId: string,
  terminateDate: Date,
) {
  return manager.getRepository(Bill).findOne({
    where: {
      leaseId,
      status: Not(BillStatus.VOID),
      source: In([BillSource.INITIAL, BillSource.PERIODIC]),
      category: BillCategory.RENT,
      billingCycleStart: LessThanOrEqual(terminateDate),
    },
    order: { billingCycleStart: 'DESC' },
  });
}
