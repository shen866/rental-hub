import { EntityManager, In } from 'typeorm';
import {
  MasterLease,
  MasterLeaseStatus,
  OCCUPYING_MASTER_LEASE_STATUSES,
} from '../entities/master-lease.entity';
export function activeApartmentContract(
  manager: EntityManager,
  id: string,
  apartmentId: string,
) {
  return manager.findOneBy(MasterLease, {
    id,
    apartmentId,
    status: MasterLeaseStatus.ACTIVE,
  });
}
export function occupyingContract(manager: EntityManager, apartmentId: string) {
  return manager.getRepository(MasterLease).findOne({
    where: { apartmentId, status: In(OCCUPYING_MASTER_LEASE_STATUSES) },
  });
}
