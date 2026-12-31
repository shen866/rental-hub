import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectSoak } from './check-soak.mjs';

const at = (n) => new Date(Date.UTC(2026, 0, 1, 4) + n * 30000).toISOString();
const day = (n) =>
  new Date(Date.parse(at(n)) + 8 * 3600000).toISOString().slice(0, 10);
const group = (requests) => ({ requests, failures: 0, timeouts: 0 });
const route = (requests) => ({
  ...group(requests),
  p50Ms: 23,
  p95Ms: 100,
  maxMs: 110,
});
const start = {
  quietMs: 10000,
  loadBudgetMs: 20000,
  event: 'D5_START',
  at: at(0),
  seconds: 259200,
  poolMax: 3,
};
const sample = (windows) => ({
  event: 'D5_SAMPLE',
  at: at(windows),
  day: day(windows - 1),
  windows,
  window: { query: group(70), write: group(20), report: group(10) },
  loadMs: 20000,
  recoveryMs: 10000,
  overrunMs: 0,
  dispatched: 20,
  dispatchP95Ms: 2000,
  dispatchMaxMs: 2100,
  routes: {
    rooms: route(30),
    leases: route(20),
    bills: route(20),
    'expenses/manual': route(20),
    'ledger/overview': route(10),
  },
  rssMiB: 400,
  waiting: 0,
  stalled: 0,
  retries: 0,
  connections: 2,
});
const line = (row) => JSON.stringify(row) + '\n';
const first = line(start) + line(sample(1));
test('未退出、日志中断、失败退出及拼接均不能通过', () => {
  const now = Date.parse(at(2));
  assert.equal(inspectSoak(first, undefined, now).samples, 1);
  assert.throws(() => inspectSoak(first, undefined, now + 61000));
  assert.throws(() => inspectSoak(first, '1'));
  assert.throws(() => inspectSoak(first, '0'));
  assert.throws(() => inspectSoak(first + first, undefined, now));
  assert.throws(() => inspectSoak(first + line(sample(3)), undefined, now));
});
test('完整合成日志跨三天，末日错一笔即拒绝', () => {
  const lines = [line(start)];
  let expected = 0;
  for (let n = 1; n <= 8640; n++) {
    lines.push(line(sample(n)));
    expected += 20;
    if (day(n) !== day(n - 1) || n === 8640) {
      lines.push(
        line({
          event: 'D5_DAY',
          day: day(n - 1),
          expected,
          invoices: expected,
          unique: expected,
          requests: expected,
          payments: expected,
          correct: expected,
          stages: [
            '租约交接与到期流转',
            '拿房合同到期流转',
            '应收出账',
            '应付出账',
          ].map((stage) => ({
            stage,
            attempts: 1,
            finished: true,
          })),
        }),
      );
      expected = 0;
    }
  }
  lines.push(
    line({
      event: 'D5_RESULT',
      durationSeconds: 259200,
      dispatched: 172800,
      dispatchMaxMs: 2100,
      overruns: 0,
      requests: 864000,
      total: {
        query: group(604800),
        write: group(172800),
        report: group(86400),
      },
      routes: {
        rooms: route(259200),
        leases: route(172800),
        bills: route(172800),
        'expenses/manual': route(172800),
        'ledger/overview': route(86400),
      },
      rollovers: 3,
      failures: 0,
      p95Ms: 100,
    }),
  );
  const log = lines.join('');
  const summary = inspectSoak(log, '0');
  assert.equal(summary.days.length, 4);
  assert.equal(summary.metrics.dispatched, 172800);
  assert.equal(summary.metrics.minRecoveryMs, 10000);
  const oldStart = { ...start, quietMs: undefined, loadBudgetMs: undefined };
  const legacy = inspectSoak(line(oldStart) + lines.slice(1).join(''), '0');
  assert.equal(legacy.incomplete, true);
  assert.equal(legacy.result, undefined);
  assert.throws(
    () => inspectSoak(log.replace('应付出账', '应收出账'), '0'),
    /每日任务/,
  );
  assert.throws(
    () => inspectSoak(log.replace('应付出账', '其他任务'), '0'),
    /每日任务/,
  );
  assert.throws(() =>
    inspectSoak(log.replace('"dispatched":172800', '"dispatched":172799'), '0'),
  );

  const result = JSON.parse(lines.at(-1));
  const incomplete = (changes) =>
    inspectSoak(
      lines.slice(0, -1).join('') + line({ ...result, ...changes }),
      '0',
    );
  assert.throws(() => incomplete({ routes: undefined }), /rooms/);
  assert.throws(() => incomplete({ total: undefined }), /分组累计/);
  lines[lines.length - 2] = line({ ...JSON.parse(lines.at(-2)), correct: 1 });
  assert.throws(() => inspectSoak(lines.join(''), '0'), /correct/);
});
test('慢轮单独记录超时长，低谷不足及接口缺样会被拒绝', () => {
  const inspect = (changes) =>
    inspectSoak(
      line(start) +
        line({
          ...sample(1),
          at: at(1.5),
          loadMs: 32000,
          overrunMs: 12000,
          ...changes,
        }),
      undefined,
      Date.parse(at(2)),
    );
  const { metrics } = inspect({});
  assert.equal(metrics.overruns, 1);
  assert.equal(metrics.worstWindowP95Ms['ledger/overview'], 100);
  assert.equal(metrics.dispatched, 20);
  assert.throws(() => inspect({ recoveryMs: 9999 }), /低谷/);
  assert.throws(() => inspect({ routes: { rooms: route(29) } }), /rooms/);
  assert.throws(() => inspect({ dispatchP95Ms: 2200 }));
  for (const key of [
    'recoveryMs',
    'loadMs',
    'routes',
    'dispatchP95Ms',
    'dispatched',
  ]) {
    assert.throws(() => inspect({ [key]: undefined }), key);
  }
  assert.throws(
    () => inspect({ routes: { rooms: { ...route(30), p50Ms: null } } }),
    /rooms/,
  );
});
