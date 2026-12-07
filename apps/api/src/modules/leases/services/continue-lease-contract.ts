import { leaseFeesOn } from '../entities/dated-lease-fees';
import { replaceLeaseFees } from './leases.service';
import { datedTermOn } from '../../../common/utils/dated-rates';
import { EntityManager } from 'typeorm';
import {
  Lease,
  LeaseStatus,
  RentCycle,
  monthlyLeaseAmount,
  leaseRentOn,
  rentChangesForVersion,
} from '../entities/lease.entity';
import { LeaseFee } from '../entities/lease-fee.entity';
import { KeyRecord } from '../entities/key-record.entity';
import { allocateLeaseRef } from './lease-ref';
import { billingCycleIndex, rentMonthStart } from '../entities/rental-month';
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
  const lastCycle = billingCycleIndex(old, endDate);
  const lastCycleStart = rentMonthStart(
    old.billingAnchorDate ?? old.startDate,
    lastCycle,
  ).toDate();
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
      rentCycle: RentCycle.MONTHLY,
      rentAmount: monthlyLeaseAmount(
        old,
        startDate,
        leaseRentOn(old, dateKeyOf(startDate)),
      ),
      paymentDay: datedTermOn(
        startDate,
        'paymentDay',
        old.paymentDay,
        rentChangesForVersion(old),
      ),
      depositAmount: datedTermOn(
        startDate,
        'depositAmount',
        old.depositAmount,
        rentChangesForVersion(old),
      ),
      waterUnitPrice: datedTermOn(
        startDate,
        'waterUnitPrice',
        old.waterUnitPrice,
        rentChangesForVersion(old),
      ),
      powerUnitPrice: datedTermOn(
        startDate,
        'powerUnitPrice',
        old.powerUnitPrice,
        rentChangesForVersion(old),
      ),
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
  const priorFees = await manager
    .getRepository(LeaseFee)
    .findBy({ leaseId: id });
  const nextFees = leaseFeesOn(
    priorFees,
    rentChangesForVersion(old),
    startDate,
  );
  await replaceLeaseFees(
    manager,
    successor.id,
    nextFees.map((fee) => ({
      ...fee,
      amount: monthlyLeaseAmount(old, startDate, fee.amount),
    })),
    priorFees,
  );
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
