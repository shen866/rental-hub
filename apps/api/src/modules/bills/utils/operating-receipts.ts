/**
 * 经营现金按发生时间和租约归集。混合收款只剔除分摊到押金的现金；
 * 原款退款的分摊为负数，在退款发生日扣除其中的经营部分。
 */
export const operatingReceiptEntriesSql = `
  SELECT p."leaseId", p."paidAt" AS "occurredAt",
         p.amount - COALESCE((
           SELECT SUM(a.amount) FROM payment_allocations a
           JOIN bills b ON b.id = a."billId"
           WHERE a."paymentId" = p.id AND a."refundId" IS NULL AND b.category = 'DEPOSIT'
         ), 0) AS amount
  FROM payments p
  UNION ALL
  SELECT p."leaseId", f."refundedAt" AS "occurredAt",
         -f.amount - COALESCE((
           SELECT SUM(a.amount) FROM payment_allocations a
           JOIN bills b ON b.id = a."billId"
           WHERE a."paymentId" = p.id AND a."refundId" = f.id AND b.category = 'DEPOSIT'
         ), 0) AS amount
  FROM payment_refunds f JOIN payments p ON p.id = f."paymentId"
`;
