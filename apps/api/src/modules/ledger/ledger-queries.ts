import { cashRoomsSql } from '../apartments';
import { receivableProgressSql, operatingReceiptEntriesSql } from '../bills';
import { exitCashSql } from '../master-leases';
import { dueExpensesSql, operatingDisbursementsSql } from '../expenses';
// 汇总和脱敏明细共用现金口径。仅使用经营金额，不读取姓名、联系方式、备注或凭证。
// 三个入口均以 $2、$3 传入现金时间区间。先限定当期再物化，避免统计滞后时按每间房重复扫描收款和分摊。
// 复合外键保证实付与应付的 scopeId 一致。原单作废仍保留已发生的收付及冲正。
export const receiptsAndExitCashSql = `
 WITH period_receipts AS MATERIALIZED (
   SELECT * FROM (${operatingReceiptEntriesSql}) receipts
   WHERE receipts."occurredAt">=$2 AND receipts."occurredAt"<$3
 )
 SELECT r."apartmentId",cash."occurredAt",true AS incoming,cash.amount,cash."transactionId",cash."paymentId" AS "sourceId",
 CASE WHEN cash."paymentId" IS NULL THEN 'booking' ELSE 'payment' END AS kind,cash.origin,r."roomNo" AS subject
 FROM period_receipts cash JOIN (${cashRoomsSql}) r ON r.id=cash."roomId"
 UNION ALL
${exitCashSql}`;

export const operatingCashSql = `${receiptsAndExitCashSql}
UNION ALL
${operatingDisbursementsSql}`;

export const progressSql = `${receivableProgressSql}, expense_amounts AS (${dueExpensesSql})`;
