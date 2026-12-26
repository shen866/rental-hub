import type { DataSource } from 'typeorm';
import { issuedPeriodBillIds, operatingReceiptEntriesSql } from '../bills';

// 汇总和脱敏明细共用现金口径。仅使用经营金额，不读取姓名、联系方式、备注或凭证。
// 三个入口均以 $2、$3 传入现金时间区间。先限定当期再物化，避免统计滞后时按每间房重复扫描收款和分摊。
// 复合外键保证实付与应付的 scopeId 一致。原单作废仍保留已发生的收付及冲正。
export const receiptsAndExitCashSql = `
 WITH period_receipts AS MATERIALIZED (
   SELECT * FROM (${operatingReceiptEntriesSql}) receipts
   WHERE receipts."occurredAt">=$2 AND receipts."occurredAt"<$3
 )
 SELECT r."apartmentId",cash."occurredAt",true AS incoming,cash.amount,cash."transactionId",cash."paymentId" AS "sourceId",
 CASE WHEN cash."paymentId" IS NULL THEN 'booking' ELSE 'payment' END AS kind
 FROM period_receipts cash JOIN rooms r ON r.id=cash."roomId"
 UNION ALL
 SELECT "apartmentId","terminatedAt",true,"exitIncome",id,id,'master' FROM master_leases
 UNION ALL
 SELECT "apartmentId","terminatedAt",false,"exitExpense",id,id,'master' FROM master_leases`;

export const operatingCashSql = `${receiptsAndExitCashSql}
UNION ALL
 SELECT d."scopeId",d."paidAt",false,d.amount,d.id,d."expenseId",'expense'
 FROM disbursements d
 WHERE NOT EXISTS (SELECT FROM expenses e WHERE e.source='DEPOSIT' AND e.id=d."expenseId")`;

// 月结与工作台共用到期日、抵扣及减免口径。
export const receivableProgressSql = `WITH tenant_leases AS (
        SELECT l.id,r."apartmentId" FROM leases l JOIN rooms r ON r.id=l."roomId" WHERE r."apartmentId"=ANY($1::uuid[]) AND (NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=l.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED'))
      ), period_bills AS (
        SELECT l."apartmentId",b.id, COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") AS day, b.status, b."confirmedAmount", b."paidAmount", b."settlementOffsetAmount"
        FROM bills b JOIN tenant_leases l ON l.id=b."leaseId"
        LEFT JOIN bill_statement_items i ON i."billId"=b.id
        LEFT JOIN bill_statements s ON s.id=i."statementId"
        WHERE b.category <> 'DEPOSIT' AND b."deletedAt" IS NULL AND b.status NOT IN ('VOID','UNVERIFIED') AND b."confirmedAmount" > 0
          AND ((COALESCE(b."dueDate",b."billingCycleStart") >= $4 AND COALESCE(b."dueDate",b."billingCycleStart") < $5)
               OR b.id IN (${issuedPeriodBillIds}))
          AND COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") >= $4
          AND COALESCE(s."dueDate",b."dueDate",b."billingCycleStart") < $5
      ), bill_amounts AS (
        SELECT b."apartmentId",b.id,b.day,b.status, b."confirmedAmount"-b."paidAmount" AS balance,
          b."confirmedAmount" - b."settlementOffsetAmount" - COALESCE((
            SELECT SUM(a."discountAmount") FROM payment_allocations a WHERE a."billId"=b.id
          ),0) AS due
        FROM period_bills b
      )`;

export const progressSql = `${receivableProgressSql}, expense_amounts AS (
 SELECT e."scopeId" AS "apartmentId",e.id,e."dueDate" AS day,e."totalAmount"-e."settlementOffsetAmount" AS due, e."paidAmount"
 FROM expenses e
        WHERE e."scopeId"=ANY($1) AND e.source <> 'DEPOSIT'
          AND e."deletedAt" IS NULL AND e.status <> 'VOID' AND e."totalAmount">0 AND e."dueDate">=$4 AND e."dueDate"<$5
        )`;

export type VacancyDay = {
  apartmentId: string;
  day: string;
  status: string | null;
  vacant: boolean;
  share: string | null;
};

/** 按经营日取当日房态、有效拿房合同和分摊；未留存的历史区间返回未知。 */
export async function vacancyRows(
  ids: string[],
  roomId: string | undefined,
  start: Date,
  end: Date,
  today: Date,
  manager: Pick<DataSource, 'query' | 'getRepository'>,
) {
  if (start > today) return [];
  return manager.query<VacancyDay[]>(
    `SELECT r."apartmentId",day::date::text AS day, h.status,h."shareRatio" AS share,
        (h.status='VACANT' OR (h.status='PENDING_MOVE_IN' AND day::date<h."handoverOn") OR
          (h.status='PENDING_MOVE_OUT' AND day::date>=h."handoverOn")) IS TRUE AS vacant
       FROM rooms r CROSS JOIN (
         SELECT $3::date + n AS day FROM generate_series(0,least($4::date-1,$5::date)-$3::date) n
       ) dates
       LEFT JOIN LATERAL (SELECT * FROM room_operating_history h WHERE h."roomId"=r.id AND h.since<=day::date ORDER BY since DESC LIMIT 1) h ON true
       WHERE r."apartmentId"=ANY($1::uuid[]) AND ($2::uuid IS NULL OR r.id=$2)
       AND day::date >= (r."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date
       AND (r."deletedAt" IS NULL OR day::date<(r."deletedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date)`,
    [
      ids,
      roomId ?? null,
      start.toISOString().slice(0, 10),
      end.toISOString().slice(0, 10),
      today.toISOString().slice(0, 10),
    ],
  );
}
