import assert from 'node:assert/strict';
import test from 'node:test';
import {
  roomDisplay,
  status,
} from '../src/components/business/Matrix/roomTone.ts';

const room = {
  operation: 'OPERATING',
  occupancy: 'OCCUPIED',
  source: 'CURRENT',
  expiry: 'EXPIRING',
  plan: 'CHECKOUT',
  planDate: '2027-01-01',
};

test('预约退房仍占房，仅到期、换房与维修限制不计为预约退房', () => {
  assert.deepEqual(roomDisplay(room), { tone: 'leaving', markers: '' });
  for (const plan of ['NONE', 'TRANSFER_OUT', 'HANDOVER'])
    assert.equal(status({ ...room, plan }), 'occupied');
  assert.equal(status({ ...room, maintenance: 'BLOCKING' }), 'repair');
  assert.equal(status({ ...room, operation: 'CLOSED' }), 'inactive');
  assert.equal(
    status({ ...room, occupancy: 'VACANT', booking: 'RESERVED' }),
    'reserved',
  );
  assert.equal(
    status({ ...room, occupancy: 'VACANT', plan: 'NONE' }),
    'vacant',
  );
});
test('未来推演仅在计划日之后标明预计腾房，日期不可见时不猜测', () => {
  const projected = { ...room, source: 'PROJECTED', day: '2027-01-02' };
  assert.deepEqual(roomDisplay(projected), {
    tone: 'leaving',
    markers: '预计腾房',
  });
  assert.equal(roomDisplay({ ...projected, day: room.planDate }).markers, '');
  assert.equal(roomDisplay({ ...projected, planDate: undefined }).markers, '');
  assert.equal(roomDisplay({ ...projected, source: 'CURRENT' }).markers, '');
});
