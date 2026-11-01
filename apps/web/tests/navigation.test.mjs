import test from 'node:test';
import assert from 'node:assert/strict';
import { directBackFallback } from '../src/mobile/lib/navigation.ts';

test('深链返回进入稳定的对象或任务上级上下文', () => {
  assert.equal(directBackFallback('/leases/new'), '/leases');
  assert.equal(directBackFallback('/rooms/room-105'), '/apartments');
  assert.equal(
    directBackFallback('/apartments/apartment-1/rooms'),
    '/apartments',
  );
  assert.equal(directBackFallback('/leases/lease-1'), '/leases');
  assert.equal(directBackFallback('/tasks'), '/');
});
