import assert from 'node:assert/strict';
import test from 'node:test';
import { primaryAction } from '../src/components/ui/actionPriority.ts';

test('详情按业务顺序只突出首个可用的主要入口', () => {
  const checkout = { id: 'checkout', primary: true };
  const collect = { id: 'collect', primary: true };
  assert.equal(primaryAction([{ id: 'history' }, checkout, collect]), checkout);
  assert.equal(
    primaryAction([{ ...checkout, disabled: true }, collect]),
    collect,
  );
});

test('危险和禁用操作不能成为主操作，必要时回退到相关信息', () => {
  const excluded = [
    { id: 'delete', primary: true, danger: true },
    { id: 'edit', disabled: true },
  ];
  const history = { id: 'history' };
  assert.equal(primaryAction(excluded), undefined);
  assert.equal(primaryAction([...excluded, history, { id: 'room' }]), history);
  assert.equal(primaryAction([]), undefined);
});
