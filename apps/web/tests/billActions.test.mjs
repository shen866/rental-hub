import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findLeaseCollectibleBill,
  isBillCollectible,
} from '../src/mobile/lib/bills.ts';

const bill = (status, confirmedAmount = 1000, paidAmount = 0) => ({
  status,
  confirmedAmount,
  paidAmount,
});

test('仅展示后端允许且仍有余额的收款任务', () => {
  for (const status of ['UNPAID', 'PARTIAL', 'PENDING', 'WRITTEN_OFF']) {
    assert.equal(isBillCollectible(bill(status)), true, status);
  }
  for (const status of ['UNVERIFIED', 'REFUND_PENDING', 'PAID', 'VOID']) {
    assert.equal(isBillCollectible(bill(status)), false, status);
  }
  assert.equal(isBillCollectible(bill('UNPAID', 1000, 1000)), false);
});

test('房间和租约入口优先选择最早到期的可收款账单', () => {
  const bills = [
    {
      id: 'later',
      leaseId: 'lease-1',
      status: 'UNPAID',
      confirmedAmount: 1000,
      paidAmount: 0,
      dueDate: '2026-11-01',
      billingDate: '2026-10-24',
    },
    {
      id: 'partial-first',
      leaseId: 'lease-1',
      status: 'PARTIAL',
      confirmedAmount: 1000,
      paidAmount: 200,
      dueDate: '2026-10-01',
      billingDate: '2026-09-24',
    },
    {
      id: 'unverified',
      leaseId: 'lease-1',
      status: 'UNVERIFIED',
      confirmedAmount: 1000,
      paidAmount: 0,
      dueDate: '2026-09-01',
      billingDate: '2026-08-24',
    },
    {
      id: 'other-lease',
      leaseId: 'lease-2',
      status: 'UNPAID',
      confirmedAmount: 1000,
      paidAmount: 0,
      dueDate: '2026-08-01',
      billingDate: '2026-07-24',
    },
  ];
  assert.equal(
    findLeaseCollectibleBill(bills, 'lease-1')?.id,
    'partial-first',
  );
  assert.equal(findLeaseCollectibleBill(bills, 'missing'), undefined);
});
