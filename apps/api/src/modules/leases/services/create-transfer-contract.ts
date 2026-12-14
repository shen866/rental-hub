import { EntityManager } from 'typeorm';
import { leaseFeesOn } from '../entities/dated-lease-fees';
import { datedTermOn } from '../../../common/utils/dated-rates';
import {
  Lease,
  LeaseStatus,
  RentCycle,
  monthlyLeaseAmount,
  rentChangesForVersion,
} from '../entities/lease.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { allocateLeaseRef } from './lease-ref';
import { replaceLeaseFees } from './leases.service';
import type { RenewLeaseDto } from '../dto/renew-lease.dto';

/** 原约和承包合同已锁定；新约与继承的附加费同事务建立。 */
export async function createTransferContract(
  manager: EntityManager,
  current: Lease,
  dto: Omit<RenewLeaseDto, 'endDate'>,
  roomId: string,
  masterLeaseId: string,
  startDate: Date,
  endDate: Date | null,
  depositAmount: number,
  terms: Pick<Lease, 'rentAmount' | 'waterUnitPrice' | 'powerUnitPrice'>,
) {
  const repo = manager.getRepository(Lease);
  const changes = rentChangesForVersion(current);
  const successor = await repo.save(
    repo.create({
      ref: await allocateLeaseRef(manager),
      roomId,
      tenantId: current.tenantId,
      transferFromLeaseId: current.id,
      masterLeaseId,
      startDate,
      endDate,
      signedEndDate: endDate,
      rentCycle: RentCycle.MONTHLY,
      paymentDay:
        dto.paymentDay ??
        datedTermOn(startDate, 'paymentDay', current.paymentDay, changes),
      rentAmount: terms.rentAmount,
      waterUnitPrice: terms.waterUnitPrice,
      powerUnitPrice: terms.powerUnitPrice,
      depositAmount,
      status: LeaseStatus.ACTIVE,
      reservedUntil: null,
      autoRenew: endDate ? (dto.autoRenew ?? current.autoRenew) : false,
    }),
  );
  const inherited = await manager
    .getRepository(LeaseFee)
    .findBy({ leaseId: current.id });
  await replaceLeaseFees(
    manager,
    successor.id,
    dto.fees ??
      leaseFeesOn(inherited, changes, startDate).map((fee) => ({
        ...fee,
        amount: monthlyLeaseAmount(current, startDate, fee.amount),
      })),
    inherited,
  );
  return successor;
}
