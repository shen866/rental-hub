/**
 * 经营现金按发生时间和房间归集，未结转的定金取预订实收，已结转的取租约流水。混合收款只剔除分摊到押金的现金；
 * 原款退款的分摊为负数，在退款发生日扣除其中的经营部分。
 */
const leaseReceiptsSql = `
  SELECT p.id AS "transactionId",p.id AS "paymentId",p."leaseId", p."paidAt" AS "occurredAt",
         p.amount - COALESCE((
           SELECT SUM(a.amount) FROM payment_allocations a
           JOIN bills b ON b.id = a."billId"
           WHERE a."paymentId" = p.id AND a."refundId" IS NULL AND b.category = 'DEPOSIT'
         ), 0) AS amount
  FROM payments p
  UNION ALL
  SELECT f.id AS "transactionId",p.id AS "paymentId",p."leaseId", f."refundedAt" AS "occurredAt",
         -f.amount - COALESCE((
           SELECT SUM(a.amount) FROM payment_allocations a
           JOIN bills b ON b.id = a."billId"
           WHERE a."paymentId" = p.id AND a."refundId" = f.id AND b.category = 'DEPOSIT'
         ), 0) AS amount
  FROM payment_refunds f JOIN payments p ON p.id = f."paymentId"
`;

export const operatingReceiptEntriesSql = `
  SELECT l."roomId", cash."occurredAt", cash.amount,cash."transactionId",cash."paymentId" FROM (${leaseReceiptsSql}) cash
  JOIN leases l ON l.id = cash."leaseId"
  WHERE NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=l.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')
  UNION ALL
  SELECT b."roomId", b."depositPaidAt", b."depositAmount",b.id,NULL::uuid FROM bookings b
  WHERE b."depositAmount" IS NOT NULL AND b."paymentId" IS NULL
  UNION ALL
  SELECT b."roomId", b."refundedAt", -b."depositAmount",b.id,NULL::uuid FROM bookings b
  WHERE b."refundedAt" IS NOT NULL
`;
