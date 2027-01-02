import { managedCashLeasesSql } from '../leases';
import { cashRoomsSql } from '../apartments';

export const roomDebtSql = `SELECT l."roomId",array_agg(b.id ORDER BY b."billingCycleStart",b.id) FILTER(WHERE b."confirmedAmount">b."paidAmount") ids,sum(greatest(0,b."confirmedAmount"-b."paidAmount"))::float8 due FROM bills b JOIN (${managedCashLeasesSql}) l ON l.id=b."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" WHERE r."apartmentId"=$1 AND b."deletedAt" IS NULL AND b.status IN ('UNPAID','PARTIAL','PENDING') GROUP BY l."roomId"`;

export const billEvidenceSql = `SELECT r."roomNo",b."billingCycleStart"::text AS day,b.category,b."confirmedAmount" total,b."paidAmount" paid,b.status FROM bills b JOIN (${managedCashLeasesSql}) l ON l.id=b."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" WHERE r."apartmentId"=$1 AND b.id=$2 AND b."deletedAt" IS NULL`;

export const paymentEvidenceSql = `SELECT r."roomNo",p.amount total,p."unallocatedAmount" surplus,(SELECT coalesce(sum(f.amount),0) FROM payment_refunds f WHERE f."paymentId"=p.id) refunds,b."billingCycleStart"::text AS day,b.category,a.amount paid FROM payments p JOIN (${managedCashLeasesSql}) l ON l.id=p."leaseId" JOIN (${cashRoomsSql}) r ON r.id=l."roomId" LEFT JOIN payment_allocations a ON a."paymentId"=p.id LEFT JOIN bills b ON b.id=a."billId" WHERE r."apartmentId"=$1 AND p.id=$2 ORDER BY day,a.id`;
