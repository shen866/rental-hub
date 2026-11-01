import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInitialDraft,
  parseLeaseDraft,
} from '../src/mobile/features/leases/leaseDraft.ts';

test('签约草稿恢复保留有效输入与房间上下文', () => {
  const initial = createInitialDraft('room-105');
  const raw = JSON.stringify({
    ...initial,
    tenantId: 'tenant-2',
    rentAmount: 3700,
    paymentDay: 5,
    rentCycle: 'QUARTERLY',
  });
  const restored = parseLeaseDraft(raw, 'room-105');
  assert.equal(restored.roomId, 'room-105');
  assert.equal(restored.tenantId, 'tenant-2');
  assert.equal(restored.rentAmount, 3700);
  assert.equal(restored.paymentDay, 5);
  assert.equal(restored.rentCycle, 'QUARTERLY');
});

test('损坏或越类型草稿不会污染表单', () => {
  assert.equal(parseLeaseDraft('{broken', 'room-105'), null);
  assert.equal(parseLeaseDraft('[]', 'room-105'), null);
  const restored = parseLeaseDraft(
    JSON.stringify({
      tenantId: 42,
      rentAmount: '3700',
      rentCycle: 'WEEKLY',
      paymentDay: 3,
    }),
    'room-105',
  );
  assert.equal(restored.roomId, 'room-105');
  assert.equal(restored.tenantId, '');
  assert.equal(restored.rentAmount, null);
  assert.equal(restored.rentCycle, 'MONTHLY');
  assert.equal(restored.paymentDay, 3);
});

import { suggestedEndDate } from '../src/mobile/features/leases/leaseDraft.ts';

test('到期建议只根据起租日生成且保持 ISO 格式', () => {
  assert.equal(suggestedEndDate('2026-10-31'), '2027-10-31');
  assert.equal(suggestedEndDate('invalid'), '');
});
