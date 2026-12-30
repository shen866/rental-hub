import { EntityManager, In, IsNull, MoreThan } from 'typeorm';
import { networkFeeNames } from '../../leases/entities/network-fee';
import { Bill } from '../entities/bill.entity';
import { LeaseCharge } from '../entities/lease-charge.entity';
export function leaseHasBills(manager: EntityManager, leaseId: string) {
  return manager.getRepository(Bill).existsBy({ leaseId });
}

export function importedNetworkFee(
  manager: EntityManager,
  leaseId: string,
  today: string,
) {
  const where = { leaseId, name: In(networkFeeNames) };
  return manager.getRepository(LeaseCharge).findOne({
    where: [
      { ...where, stopDate: IsNull() },
      { ...where, stopDate: MoreThan(today) },
    ],
    order: { startDate: 'ASC', id: 'ASC' },
  });
}
