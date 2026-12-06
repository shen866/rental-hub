import { EntityManager } from 'typeorm';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { allocateLeaseRef } from './lease-ref';
import { replaceLeaseFees } from './leases.service';
import type { RenewLeaseDto } from '../dto/renew-lease.dto';

/** 原约和承包合同已锁定；新约与继承的附加费同事务建立。 */
export async function createTransferContract(
  manager: EntityManager,
  current: Lease,
  dto: RenewLeaseDto,
  roomId: string,
  masterLeaseId: string,
  startDate: Date,
  endDate: Date,
  depositAmount: number,
  terms: Pick<Lease, 'rentAmount' | 'waterUnitPrice' | 'powerUnitPrice'>,
) {
  const repo = manager.getRepository(Lease);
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
      rentCycle: dto.rentCycle ?? current.rentCycle,
      paymentDay: dto.paymentDay ?? current.paymentDay,
      rentAmount: terms.rentAmount,
      waterUnitPrice: terms.waterUnitPrice,
      powerUnitPrice: terms.powerUnitPrice,
      depositAmount,
      status: LeaseStatus.ACTIVE,
      reservedUntil: null,
      autoRenew: dto.autoRenew ?? current.autoRenew,
    }),
  );
  const inherited = await manager
    .getRepository(LeaseFee)
    .findBy({ leaseId: current.id });
  await replaceLeaseFees(
    manager,
    successor.id,
    dto.fees ?? inherited,
    inherited,
  );
  return successor;
}
