import assert from 'node:assert/strict';
import test from 'node:test';
import { depositEntry } from '../src/pages/leases/depositEntry.ts';

test('直接退押与账单冲回分别展示，保留原流水符号', () => {
  const row = Object.freeze({ type: 'CHARGE', amount: -200 });
  assert.deepEqual(depositEntry(row), { action: '收款冲回', amount: 200 });
  assert.deepEqual(depositEntry({ type: 'REFUND', amount: 300 }), {
    action: '退还',
    amount: 300,
  });
  assert.deepEqual(depositEntry({ type: 'CHARGE', amount: 1500 }), {
    action: '收取',
    amount: 1500,
  });
  assert.deepEqual(depositEntry({ type: 'DEDUCT', amount: 50 }), {
    action: '抵扣',
    amount: 50,
  });
});
