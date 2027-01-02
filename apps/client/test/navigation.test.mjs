import assert from 'node:assert/strict';
import test from 'node:test';
import { recruitRedirect } from '../src/layout/recruitRedirect.ts';

test('旧招租地址只替换视图，保留目标公寓', () => {
  assert.equal(recruitRedirect('', false), '/rooms?filter=available');
  assert.equal(
    recruitRedirect('?apt=a&view=bookings', true),
    '/rooms?apt=a&filter=reserved',
  );
  assert.equal(
    recruitRedirect('?filter=reserved', false),
    '/rooms?filter=reserved',
  );
});
test('招租办理保持原地址，带看关闭时安全回到房源', () => {
  for (const view of ['reserve', 'sign'])
    assert.equal(recruitRedirect('?view=' + view, false), null);
  for (const view of ['visit', 'visits']) {
    assert.equal(
      recruitRedirect('?view=' + view, false),
      '/rooms?filter=available',
    );
    assert.equal(recruitRedirect('?view=' + view, true), null);
  }
});
