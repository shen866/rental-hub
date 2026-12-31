import { quotaLabel } from '../src/access/platformLabels.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actionLabel, auditSummary } from '../src/audit/platformLabels.ts';

test('单栋审计不显示占位建寓数', () => {
  assert.equal(actionLabel('system.initialize'), '初始化系统');
  assert.equal(auditSummary('quota.apartment', '成员 -1'), '成员 不限');
  assert.equal(auditSummary('quota.apartment', '成员 3'), '成员 3');
  assert.equal(
    auditSummary('quota.apartment', '失败 · 成员 -1'),
    '失败 · 成员 不限',
  );
  assert.equal(auditSummary('other', '成员 -1'), '成员 -1');
  assert.equal(
    auditSummary('quota.user', '公寓 -2 成员 -1 房间 0'),
    '公寓 继承默认 · 成员 不限 · 房间 0',
  );
  assert.equal(
    auditSummary('quota.apartment', '公寓 0 成员 3 房间 -1'),
    '成员 3 · 房间 不限',
  );
});

test('平台配额区分继承、不限和零', () => {
  assert.deepEqual([-2, -1, 0, 1].map(quotaLabel), [
    '继承默认',
    '不限',
    '0',
    '1',
  ]);
});
