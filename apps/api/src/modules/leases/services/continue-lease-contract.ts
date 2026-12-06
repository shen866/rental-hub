import { EntityManager } from 'typeorm';
import { Lease, LeaseStatus, CYCLE_MONTHS } from '../entities/lease.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { KeyRecord } from '../entities/key-record.entity';
import { allocateLeaseRef } from './lease-ref';
import { rentalMonthIndex, rentMonthStart } from '../entities/rental-month';
import { dateKeyOf } from '../../../common/utils/date.util';

/** 在已锁定的原约上建立接续合同，并交接钥匙、附加费和办理计划。 */
export async function continueLeaseContract(
  manager: EntityManager,
  old: Lease,
  endDate: Date,
  startDate: Date,
) {
  const repo = manager.getRepository(Lease);
  const id = old.id;
  await repo.update(id, {
    status: LeaseStatus.EXPIRED,
    terminatedAt: new Date(dateKeyOf(startDate) + 'T00:00:00+08:00'),
  });
  const months = CYCLE_MONTHS[old.rentCycle];
  const lastCycle =
    Math.floor(rentalMonthIndex(old.startDate, endDate) / months) * months;
  const lastCycleStart = rentMonthStart(old.startDate, lastCycle).toDate();
  const successor = await repo.save(
    repo.create({
      openingUsageFrom:
        old.importHandover?.rentFrom &&
        dateKeyOf(lastCycleStart) < old.importHandover.rentFrom
          ? null
          : lastCycleStart,
      ref: await allocateLeaseRef(manager),
      renewedFromLeaseId: old.id,
      tenantId: old.tenantId,
      roomId: old.roomId,
      masterLeaseId: old.masterLeaseId,
      startDate,
      endDate: null,
      signedEndDate: null,
      autoRenew: false,
      autoRenewedAt: new Date(),
      status: LeaseStatus.ACTIVE,
      rentCycle: old.rentCycle,
      rentAmount: old.rentAmount,
      paymentDay: old.paymentDay,
      depositAmount: old.depositAmount,
      waterUnitPrice: old.waterUnitPrice,
      powerUnitPrice: old.powerUnitPrice,
    }),
  );
  if (old.checkoutPlan)
    await manager.query(
      'UPDATE lease_checkout_plans SET "leaseId"=$2 WHERE "leaseId"=$1',
      [id, successor.id],
    );
  if (old.plannedTransferDate)
    await manager.query(
      'UPDATE lease_transfer_plans SET "leaseId"=$2 WHERE "leaseId"=$1',
      [id, successor.id],
    );
  const fees = manager.getRepository(LeaseFee);
  for (const { name, amount, type, feeTypeId } of await fees.findBy({
    leaseId: id,
  }))
    await fees.save({ leaseId: successor.id, name, amount, type, feeTypeId });
  await manager
    .getRepository(KeyRecord)
    .update({ leaseId: id }, { leaseId: successor.id });
  return successor;
}

export async function expireBeforeMove(manager: EntityManager, old: Lease) {
  if (old.status !== LeaseStatus.EXPIRED)
    await manager
      .getRepository(Lease)
      .update(old.id, { status: LeaseStatus.EXPIRED });
}
