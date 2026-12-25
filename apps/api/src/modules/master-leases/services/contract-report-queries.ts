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
