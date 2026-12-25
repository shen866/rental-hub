import { EntityManager, In, MoreThan, MoreThanOrEqual, Not } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { BillCategory } from '../entities/receivable.types';
import { Payment } from '../entities/payment.entity';
import { LeaseCharge } from '../entities/lease-charge.entity';

const contractSources = [BillSource.INITIAL, BillSource.PERIODIC];

/** 已作废或软删除的历史出账仍约束变更生效日期。 */
export function lastContractCycle(manager: EntityManager, leaseId: string) {
  return manager.getRepository(Bill).findOne({
    select: { billingCycleStart: true },
    withDeleted: true,
    where: { leaseId, source: In(contractSources) },
    order: { billingCycleStart: 'DESC' },
  });
}
export function hasIssuedCycleSince(
  manager: EntityManager,
  leaseId: string,
  since: Date,
) {
  return manager.getRepository(Bill).exists({
    withDeleted: true,
    where: {
      leaseId,
      source: In(contractSources),
      billingCycleStart: MoreThanOrEqual(since),
    },
  });
}
export function hasRentBeyond(
  manager: EntityManager,
  leaseId: string,
  end: Date,
) {
  return manager.existsBy(Bill, {
    leaseId,
    category: BillCategory.RENT,
    status: Not(BillStatus.VOID),
    periodEnd: MoreThan(end),
  });
}
export function hasInitialBill(manager: EntityManager, leaseId: string) {
  return manager.existsBy(Bill, { leaseId, source: BillSource.INITIAL });
}
export function issuedDepositBill(manager: EntityManager, id: string) {
  return manager.findOneByOrFail(Bill, { id });
}
export async function hasPaymentOrService(
  manager: EntityManager,
  leaseId: string,
) {
  return (
    (await manager.exists(Payment, {
      where: { leaseId },
      withDeleted: true,
    })) || manager.existsBy(LeaseCharge, { leaseId })
  );
}
export async function onlyUnpaidInitialBills(
  manager: EntityManager,
  leaseId: string,
) {
  const bills = await manager.find(Bill, {
    where: { leaseId },
    withDeleted: true,
  });
  return bills.every(
    (b) =>
      !b.deletedAt &&
      b.source === BillSource.INITIAL &&
      b.status === BillStatus.UNPAID &&
      !b.paidAmount &&
      !b.adjustmentType,
  );
}
export function lockContractBills(manager: EntityManager, leaseId: string) {
  return manager.find(Bill, {
    where: { leaseId },
    select: { id: true },
    order: { id: 'ASC' },
    lock: { mode: 'pessimistic_write' },
  });
}
