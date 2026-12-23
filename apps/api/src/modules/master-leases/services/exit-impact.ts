import { createHash } from 'node:crypto';
import type { EntityManager } from 'typeorm';

type ImpactLease = {
  id: string;
  ref: string;
  room: string;
  start: string;
  end: string;
  arrears: number;
  deposit: number;
  prepaid: number;
  checkout?: string;
  transfer?: string;
};

/** 与实际终止共用占房条件。余额分别聚合，避免多笔押金、收款和应收之间重复相乘。 */
export async function exitImpact(
  manager: EntityManager,
  apartmentId: string,
  contractId: string,
) {
  const [snapshot] = await manager.query<
    { rooms: number; transfers: number; leases: ImpactLease[] }[]
  >(
    `
 WITH rooms_in_scope AS (SELECT id,"roomNo","deletedAt" FROM rooms WHERE "apartmentId"=$1),
 occupied AS (SELECT l.id,l.ref,r."roomNo" AS room,l."startDate" AS start,l."endDate" AS "end",
 c."terminateDate" AS checkout,t."handoverDate" AS transfer,
 coalesce((SELECT sum(greatest(0,coalesce("confirmedAmount","totalAmount")-"paidAmount")) FROM bills WHERE "leaseId"=l.id AND "deletedAt" IS NULL AND status IN ('UNPAID','PARTIAL','PENDING')),0) AS arrears,
 coalesce((SELECT sum("paidAmount"-"deductedAmount"-"refundedAmount") FROM deposits WHERE "leaseId"=l.id AND "deletedAt" IS NULL),0) AS deposit,
 coalesce((SELECT sum("unallocatedAmount") FROM payments WHERE "leaseId"=l.id),0) AS prepaid
 FROM leases l JOIN rooms_in_scope r ON r.id=l."roomId"
 LEFT JOIN lease_checkout_plans c ON c."leaseId"=l.id
 LEFT JOIN lease_transfer_plans t ON t."leaseId"=l.id
 WHERE l."occupiesRoom" AND l."deletedAt" IS NULL)
 SELECT (SELECT count(*)::int FROM rooms_in_scope WHERE "deletedAt" IS NULL) AS rooms,
 (SELECT count(*)::int FROM lease_transfer_plans WHERE "leaseId" IN(SELECT id FROM occupied) OR "targetRoomId" IN(SELECT id FROM rooms_in_scope)) AS transfers,
 coalesce(json_agg(json_strip_nulls(row_to_json(occupied)) ORDER BY id),'[]') AS leases FROM occupied`,
    [apartmentId],
  );
  const token = createHash('sha256')
    .update(JSON.stringify([contractId, snapshot]))
    .digest('hex');
  return { ...snapshot, token };
}
