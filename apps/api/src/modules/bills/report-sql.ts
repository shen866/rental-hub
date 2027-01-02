import { managedCashLeasesSql, rentEvidenceSql } from '../leases';
import { cashRoomsSql } from '../apartments';

export const roomDebtSql = `SELECT l."roomId",array_agg(b.id ORDER BY b."billingCycleStart",b.id) FILTER(WHERE b."confirmedAmount">b."paidAmount") ids,sum(greatest(0,b."confirmedAmount"-b."paidAmount"))::float8 due FROM bills b JOIN (${managedCashLeasesSql}) l ON l.id=b."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" WHERE r."apartmentId"=$1 AND b."deletedAt" IS NULL AND b.status IN ('UNPAID','PARTIAL','PENDING') GROUP BY l."roomId"`;

/** 差额单独记账，原单金额不变。仅汇总同租约仍生效的调整，不重复累计作废记录。 */
export const billEvidenceSql = `
 SELECT r."roomNo",b."billingCycleStart"::text AS day,b.category,b."confirmedAmount" total,b."paidAmount" paid,b.status,
   b."adjustmentType" adjustment,
   (SELECT jsonb_build_array(previous, agreed) FROM (${rentEvidenceSql}) t
    WHERE b.category='RENT' AND b.source IN ('INITIAL','PERIODIC') AND b."adjustsBillId" IS NULL
      AND t.id=l.id AND t.effective=b."billingCycleStart"::text
      AND t.versions ? coalesce(b."termsVersionId",l.id)::text) AS rent,
   (SELECT jsonb_object_agg(kind,amount) FROM (
     SELECT d."adjustmentType" kind,sum(d."confirmedAmount") amount
     FROM bills d WHERE d."adjustsBillId"=b.id AND d."leaseId"=b."leaseId"
       AND d."deletedAt" IS NULL AND d.status<>'VOID' AND d."adjustmentType" IS NOT NULL
     GROUP BY d."adjustmentType") changes) AS changes,
   (SELECT jsonb_agg(jsonb_build_object('action',a.action,'total',a.before->'totalAmount',
     'paid',a.before->'paidAmount','recovered',a.after->'paidAmount') ORDER BY a."createdAt",a.id)
     FROM bill_audits a WHERE a."billId"=b.id AND
     (a.action IN ('WRITE_OFF','WRITE_OFF_RECOVERY') OR
      (a.action='RESTORE' AND a.before->>'status'='WRITTEN_OFF'))) AS losses
 FROM bills b JOIN (${managedCashLeasesSql}) l ON l.id=b."leaseId"
 JOIN (${cashRoomsSql}) r ON r.id=l."roomId"
 WHERE r."apartmentId"=$1 AND b.id=$2 AND b."deletedAt" IS NULL`;

export const paymentEvidenceSql = `SELECT r."roomNo",p.amount total,p."unallocatedAmount" surplus,(SELECT coalesce(sum(f.amount),0) FROM payment_refunds f WHERE f."paymentId"=p.id) refunds,b."billingCycleStart"::text AS day,b.category,a.amount paid FROM payments p JOIN (${managedCashLeasesSql}) l ON l.id=p."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" LEFT JOIN payment_allocations a ON a."paymentId"=p.id LEFT JOIN bills b ON b.id=a."billId" WHERE r."apartmentId"=$1 AND p.id=$2 ORDER BY day,a.id`;
