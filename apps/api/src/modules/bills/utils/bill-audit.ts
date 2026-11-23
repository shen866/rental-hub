import { EntityManager } from 'typeorm';
import { BillAudit } from '../entities/bill-audit.entity';
import { Bill } from '../entities/bill.entity';

export const billSnapshot = (bill: Bill): Record<string, unknown> => ({
  status: bill.status,
  totalAmount: bill.totalAmount,
  paidAmount: bill.paidAmount,
  revision: bill.revision,
  category: bill.category,
  confirmation: bill.confirmation,
  confirmationReason: bill.confirmationReason,
});

/** 与业务变更共用事务，保存不可覆盖的前后事实。 */
export async function recordBillAudit(
  manager: EntityManager,
  bill: Bill,
  action: string,
  reason: string,
  operatorId: string | null,
  after: Record<string, unknown>,
) {
  return manager.getRepository(BillAudit).save({
    billId: bill.id,
    action,
    reason,
    operatorId,
    before: billSnapshot(bill),
    after,
  });
}
