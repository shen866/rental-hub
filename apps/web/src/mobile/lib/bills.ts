import type { Bill } from '@rental-hub/api-client';

export function outstanding(
  bill: Pick<Bill, 'confirmedAmount' | 'paidAmount'>,
) {
  return Math.max(0, bill.confirmedAmount - bill.paidAmount);
}

export function isBillCollectible(
  bill: Pick<Bill, 'confirmedAmount' | 'paidAmount' | 'status'>,
) {
  return (
    outstanding(bill) > 0 &&
    ['UNPAID', 'PARTIAL', 'PENDING', 'WRITTEN_OFF'].includes(bill.status)
  );
}

export function findLeaseCollectibleBill(bills: Bill[], leaseId: string) {
  return bills
    .filter((bill) => bill.leaseId === leaseId && isBillCollectible(bill))
    .sort((left, right) =>
      (left.dueDate ?? left.billingDate).localeCompare(
        right.dueDate ?? right.billingDate,
      ),
    )[0];
}
