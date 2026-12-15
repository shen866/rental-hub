import type { EntityManager } from 'typeorm';

/** 金额保留 PostgreSQL 数值精度。按原始月份、方向及状态分别核对，软删记录单列。 */
export function monthlyBalances(manager: EntityManager, scoped = true) {
  const dimensions = [
    [
      'bills',
      '"billingDate"',
      "status::text||CASE WHEN \"deletedAt\" IS NULL THEN '' ELSE '/deleted' END",
      '"totalAmount"',
      '"paidAmount"',
    ],
    [
      'expenses',
      '"billingDate"',
      "status::text||CASE WHEN \"deletedAt\" IS NULL THEN '' ELSE '/deleted' END",
      '"totalAmount"',
      '"paidAmount"',
    ],
    [
      'payments',
      '"paidAt"',
      "CASE WHEN amount<0 THEN 'out' ELSE 'in' END",
      'amount',
      '"discountAmount"',
    ],
    [
      'disbursements',
      '"paidAt"',
      "CASE WHEN amount<0 THEN 'in' ELSE 'out' END",
      'amount',
      '0',
    ],
    ['payment_refunds', '"refundedAt"', "'refund'", 'amount', '0'],
    [
      'deposits',
      '"createdAt"',
      "status::text||CASE WHEN \"deletedAt\" IS NULL THEN '' ELSE '/deleted' END",
      'amount',
      '"paidAmount"-"refundedAmount"-"deductedAmount"',
    ],
    [
      'landlord_deposits',
      '"createdAt"',
      'status::text',
      'amount',
      '"paidAmount"-"refundedAmount"-"deductedAmount"',
    ],
    ['deposit_transactions', '"createdAt"', 'type::text', 'amount', '0'],
    ['landlord_deposit_transactions', '"paidAt"', 'type::text', 'amount', '0'],
  ];
  const statements = dimensions.map(
    ([table, date, kind, amount, other]) =>
      `SELECT ${scoped ? '"scopeId"' : 'NULL::uuid'} AS apartment,'${table}' AS source,to_char(${date},'YYYY-MM') AS month,${kind} AS kind,count(*)::text AS count,coalesce(sum(${amount}),0)::text AS amount,coalesce(sum(${other}),0)::text AS related FROM ${table} GROUP BY 1,2,3,4`,
  );
  return manager.query<Record<string, string | null>[]>(
    statements.join(' UNION ALL ') + ' ORDER BY 1,2,3,4',
  );
}
