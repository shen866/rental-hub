import {
  Any,
  In,
  IsNull,
  Or,
  MoreThanOrEqual,
  LessThan,
  EntityManager,
} from 'typeorm';
import { Lease } from '../entities/lease.entity';
import { KeyRecord } from '../entities/key-record.entity';

export function leasesOverlappingPeriod(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
  start: Date,
  end: Date,
  roomId?: string,
) {
  return manager.getRepository(Lease).find({
    where: {
      room: { apartmentId: Any(ids), ...(roomId ? { id: roomId } : {}) },
      startDate: LessThan(end),
      endDate: Or(IsNull(), MoreThanOrEqual(start)),
    },
    relations: { fees: true },
  });
}

export function occupiedLeasesForExport(manager: EntityManager, ids: string[]) {
  return manager.find(Lease, {
    where: {
      masterLeaseId: In(ids),
      occupiesRoom: true,
    },
    relations: { room: true, tenant: true, fees: true },
    order: { ref: 'ASC' },
  });
}

export function keyRecordsForExport(
  manager: EntityManager,
  leaseIds: string[],
) {
  return manager.findBy(KeyRecord, { leaseId: In(leaseIds) });
}

export const cashLeasesSql = `SELECT id,"roomId","tenantId","deletedAt" FROM leases`;

export const managedCashLeasesSql = `SELECT l.id,l."roomId" FROM leases l
 WHERE NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=l.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')`;

/** 仅导出预约意向，已办结的换房通过原有交接状态迁移。 */
export async function transferPlansForExport(
  manager: EntityManager,
  leaseIds: string[],
) {
  if (!leaseIds.length) return new Map<string, string>();
  const rows = await manager.query<
    {
      leaseId: string;
      targetRoomNo: string;
      handoverDate: string;
      planNote: string | null;
      initialWaterReading: number | null;
      initialPowerReading: number | null;
    }[]
  >(
    `
  SELECT p."leaseId",r."roomNo" AS "targetRoomNo",p."handoverDate"::text,p.note AS "planNote",
  p."initialWaterReading"::float8 AS "initialWaterReading",p."initialPowerReading"::float8 AS "initialPowerReading"
  FROM lease_transfer_plans p JOIN rooms r ON r.id=p."targetRoomId" AND r."apartmentId"=p."scopeId"
  WHERE p."leaseId"=ANY($1::uuid[])`,
    [leaseIds],
  );
  return new Map(
    rows.map(({ leaseId, ...snapshot }) => [leaseId, JSON.stringify(snapshot)]),
  );
}

export async function reportingOccupants(
  manager: EntityManager,
  ids: string[],
) {
  return manager.find(Lease, {
    select: {
      id: true,
      roomId: true,
      startDate: true,
      endDate: true,
      rentAmount: true,
      rentCycle: true,
      rentChanges: true,
      termsVersionId: true,
    },
    where: { roomId: Any(ids), occupiesRoom: true },
  });
}

/** 只投影生效日、版本和每期金额，不向报表传递合同备注或调租理由。 */
export const rentEvidenceSql = `
  SELECT l.id, c->>'effectiveDate' AS effective, c->'termsVersionIds' AS versions,
         c->'previousRentAmount' AS previous, c->'rentAmount' AS agreed
  FROM leases l CROSS JOIN LATERAL jsonb_array_elements(l."rentChanges") c
  WHERE NOT (c ? 'cancelledAt') AND jsonb_typeof(c->'rentAmount')='number'
    AND jsonb_typeof(c->'previousRentAmount')='number'
    AND c->'rentAmount' <> c->'previousRentAmount'`;
