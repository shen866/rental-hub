import type { Repository } from 'typeorm';
import { Bill, BillStatus } from '../entities/bill.entity';
import type { StatementView } from '../dto/bill-statement.dto';
/** 逾期派生口径（T3 决策：不落库、不依赖 cron）：未结清且 dueDate 早于今天 */
export const OPEN_BILL_STATUSES = [
  BillStatus.UNPAID,
  BillStatus.PARTIAL,
  BillStatus.PENDING,
];

export const statementViews: Record<StatementView, string> = {
  COLLECTIBLE: 'collectible > 0',
  UNPAID: 'collectible > 0 AND NOT partial',
  PARTIAL: 'collectible > 0 AND partial',
  REFUND: 'refund > 0',
  VOID: 'voided',
  WRITTEN_OFF: 'collectible=0 AND refund=0 AND written',
  PENDING: 'collectible=0 AND refund=0 AND NOT written AND pending',
  PAID: 'collectible=0 AND refund=0 AND NOT voided AND NOT written AND NOT pending',
};

/** 所有整单汇总复用在管租约和已确认费用范围，不关联一对多的核销流水。 */
export function visibleFees(repo: Repository<Bill>, onlyUnverified = false) {
  const query = repo
    .createQueryBuilder('bill')
    .innerJoin('bill.lease', 'lease')
    .leftJoin('bill.issuance', 'issuance')
    .leftJoin('issuance.statement', 'statement')
    .leftJoin('lease.room', 'room')
    .leftJoin('lease.tenant', 'tenant')
    .where(
      `lease."managementHandoverId" IS NULL AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))`,
    );
  return query.andWhere(
    onlyUnverified
      ? 'bill.status = :unverifiedStatus'
      : 'bill.status != :unverifiedStatus',
    {
      unverifiedStatus: BillStatus.UNVERIFIED,
    },
  );
}
/** 先按整单归集，不展开核销明细，避免多次收款重复计算同一项费用。 */
export function statementAmounts(repo: Repository<Bill>, month?: string) {
  const fees = visibleFees(repo).andWhere('statement.id IS NOT NULL');
  if (month)
    fees.andWhere(`to_char(statement."dueDate",'YYYY-MM') = :summaryMonth`, {
      summaryMonth: month,
    });
  return fees
    .select('statement.id', 'id')
    .addSelect(
      `SUM(CASE WHEN bill.status IN (:...openStatuses) AND bill."totalAmount">0
        THEN GREATEST(0,COALESCE(bill."confirmedAmount",bill."totalAmount")-bill."paidAmount") ELSE 0 END)`,
      'collectible',
    )
    .addSelect(
      `SUM(CASE WHEN bill.status NOT IN ('VOID','WRITTEN_OFF','UNVERIFIED','PENDING')
        THEN GREATEST(0,bill."paidAmount"-bill."totalAmount") ELSE 0 END)`,
      'refund',
    )
    .addSelect(
      `SUM(bill."paidAmount"-bill."settlementOffsetAmount"-COALESCE((SELECT sum(a."discountAmount") FROM payment_allocations a WHERE a."billId"=bill.id),0))`,
      'paid',
    )
    .addSelect(`bool_or(bill."paidAmount">0)`, 'partial')
    .addSelect(`bool_and(bill.status='VOID')`, 'voided')
    .addSelect(`bool_or(bill.status='WRITTEN_OFF')`, 'written')
    .addSelect(`bool_or(bill.status='PENDING')`, 'pending')
    .setParameter('openStatuses', OPEN_BILL_STATUSES)
    .groupBy('statement.id');
}
