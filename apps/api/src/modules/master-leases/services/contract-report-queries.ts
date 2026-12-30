import { Any, EntityManager } from 'typeorm';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';

export function contractsByApartment(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
) {
  return manager.getRepository(MasterLease).find({
    where: { apartmentId: Any(ids) },
    order: { createdAt: 'DESC' },
  });
}

export function activeContractsForExport(manager: EntityManager) {
  return manager.find(MasterLease, {
    where: { status: MasterLeaseStatus.ACTIVE },
    relations: { apartment: true, landlord: true },
    order: { id: 'ASC' },
  });
}

export const reportContractsSql = `SELECT id,"apartmentId","deletedAt" FROM master_leases`;

export const exitCashSql = ` SELECT "apartmentId","terminatedAt",true,"exitIncome",id,id,'master','exit','退出经营' FROM master_leases
 UNION ALL
 SELECT "apartmentId","terminatedAt",false,"exitExpense",id,id,'master','exit','退出经营' FROM master_leases`;

export const exitFlowsSql = `
 SELECT m.id,'exit',m.id,m."terminatedAt",v.amount,v.kind,'NONE','退出经营',NULL,NULL::uuid
 FROM master_leases m CROSS JOIN LATERAL (VALUES(m."exitIncome",'退出收入'),(-m."exitExpense",'退出支出')) v(amount,kind)`;
