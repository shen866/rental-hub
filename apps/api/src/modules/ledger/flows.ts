import { BadRequestException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { resolvePagination } from '../../common/utils/paginate';
import {
  hasPermission,
  PERMISSIONS as P,
} from '../identity/permissions.constants';
import type { FlowQueryDto, FlowResultDto } from './dto/flow.dto';

const receipts = `
 SELECT p.id,'payment' AS source,p."leaseId" AS reference,p."paidAt" AS at,p.amount,
 CASE WHEN p."reversalOfId" IS NOT NULL THEN '收款冲正' WHEN p.amount<0 THEN '退款' ELSE '收款' END AS kind,
 p.method::text,concat_ws(' · ',r."roomNo",t.name) AS title,p.note,p."reversalOfId" AS original
 FROM payments p JOIN leases l ON l.id=p."leaseId" JOIN rooms r ON r.id=l."roomId" LEFT JOIN tenants t ON t.id=l."tenantId"
 UNION ALL
 SELECT f.id,'refund',p."leaseId",f."refundedAt",-f.amount,'原款退款',f.method::text,concat_ws(' · ',r."roomNo",t.name),f.note,p.id
 FROM payment_refunds f JOIN payments p ON p.id=f."paymentId" JOIN leases l ON l.id=p."leaseId" JOIN rooms r ON r.id=l."roomId" LEFT JOIN tenants t ON t.id=l."tenantId"`;
const payments = `
 SELECT d.id,'expense',d."expenseId",d."paidAt",-d.amount,
 CASE WHEN d."reversalOfId" IS NOT NULL THEN '付款冲正' WHEN d.amount<0 THEN '追回' ELSE '付款' END,
 d.method::text,concat_ws(' · ',e."expenseCategory",e.payee),d.note,d."reversalOfId"
 FROM disbursements d JOIN expenses e ON e.id=d."expenseId"`;
const bookings = `
 SELECT b.id,'booking',b.id,v.at,v.amount,v.kind,b."depositMethod"::text,concat_ws(' · ',b."roomLabel",b."contactName"),NULL,NULL::uuid
 FROM bookings b CROSS JOIN LATERAL (VALUES (b."depositPaidAt",b."depositAmount",'预订定金'),(b."refundedAt",-b."depositAmount",'退还定金')) v(at,amount,kind)
 WHERE b."paymentId" IS NULL AND b."depositPaidAt" IS NOT NULL`;
const exits = `
 SELECT m.id,'exit',m.id,m."terminatedAt",v.amount,v.kind,'NONE','退出经营',NULL,NULL::uuid
 FROM master_leases m CROSS JOIN LATERAL (VALUES(m."exitIncome",'退出收入'),(-m."exitExpense",'退出支出')) v(amount,kind)`;

/** 流水含押金。退款独立按发生日入账，合计与分页共享同一条语句的快照。 */
export async function readFlows(
  db: DataSource,
  q: FlowQueryDto,
  permissions: string[],
) {
  if (q.from > q.to) throw new BadRequestException('起始日期不能晚于截止日期');
  const sql = [receipts];
  if (hasPermission(permissions, P.EXPENSE_VIEW)) sql.push(payments);
  if (
    hasPermission(permissions, P.LEASE_VIEW) ||
    hasPermission(permissions, P.LEASE_MANAGE)
  )
    sql.push(bookings);
  if (hasPermission(permissions, P.MASTER_LEASE_VIEW)) sql.push(exits);
  const { skip, take } = resolvePagination(q.page, q.pageSize);
  const [result] = await db.query<FlowResultDto[]>(
    `WITH filtered AS (
 SELECT * FROM (${sql.join(' UNION ALL ')}) entries
 WHERE at>=($1::date::timestamp AT TIME ZONE 'Asia/Shanghai') AND at<(($2::date+1)::timestamp AT TIME ZONE 'Asia/Shanghai')
 AND amount<>0 AND ($3::text IS NULL OR kind=$3) AND ($4::text IS NULL OR method=$4)
 AND ($5::text IS NULL OR CASE WHEN amount>0 THEN '收入' ELSE '支出' END=$5)
 AND strpos(lower(concat_ws(' ',title,kind,note,id)),lower($6))>0
 ), page AS (SELECT * FROM filtered ORDER BY at DESC,id DESC,kind DESC LIMIT $7 OFFSET $8)
 SELECT count(*)::int total,coalesce(sum(amount) FILTER (WHERE amount>0),0)::float8 income,
 coalesce(-sum(amount) FILTER (WHERE amount<0),0)::float8 expense,
 coalesce((SELECT json_agg(json_strip_nulls(row_to_json(page)) ORDER BY at DESC,id DESC,kind DESC) FROM page),'[]') items FROM filtered`,
    [
      q.from,
      q.to,
      q.kind,
      q.method,
      q.direction,
      q.keyword?.trim() ?? '',
      take,
      skip,
    ],
  );
  return result;
}
