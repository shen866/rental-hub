import { Deposit } from '../entities/deposit.entity';
import { Any, EntityManager, In } from 'typeorm';
import { LandlordDeposit } from '../entities/landlord-deposit.entity';

export function landlordDepositHistory(
  manager: Pick<EntityManager, 'getRepository'>,
  ids: string[],
) {
  return manager.getRepository(LandlordDeposit).find({
    where: { masterLease: { apartmentId: Any(ids) } },
    relations: { transactions: true },
  });
}

export function landlordDepositsForExport(
  manager: EntityManager,
  ids: string[],
) {
  return manager.findBy(LandlordDeposit, {
    masterLeaseId: In(ids),
  });
}

export function tenantDepositsForExport(
  manager: EntityManager,
  leaseIds: string[],
) {
  return manager.findBy(Deposit, { leaseId: In(leaseIds) });
}
