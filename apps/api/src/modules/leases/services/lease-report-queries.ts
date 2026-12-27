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
