import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const routeCounts = {
  rooms: 30,
  leases: 20,
  bills: 20,
  'expenses/manual': 20,
  'ledger/overview': 10,
};

function checkRoutes(routes, windows, worstWindowP95Ms) {
  for (const [path, count] of Object.entries(routeCounts)) {
    const route = routes?.[path];
    assert(route, path);
    assert.equal(route.requests, count * windows, path);
    assert(
      Number.isFinite(route.p50Ms) &&
        Number.isFinite(route.p95Ms) &&
        Number.isFinite(route.maxMs) &&
        route.p50Ms >= 0 &&
        route.p50Ms <= route.p95Ms &&
        route.p95Ms <= route.maxMs,
      path,
    );
    if (worstWindowP95Ms)
      worstWindowP95Ms[path] = Math.max(
        worstWindowP95Ms[path] ?? 0,
        route.p95Ms,
      );
  }
}

/** 只接收一次完整运行的日志，禁止拼接重启前后的样本。 */
export function inspectSoak(log, exitCode, now = Date.now()) {
  const records = log
    .split('\n')
    .slice(0, -1)
    .filter((line) => /^\s*\{.*"event"\s*:\s*"D5_/.test(line))
    .map((line) => JSON.parse(line))
    .filter((row) => row.event?.startsWith('D5_'));
  const start = records.shift();
  assert.equal(start?.event, 'D5_START');
  assert.equal(start.seconds, 259200);
  let last = Date.parse(start.at);
  const days = [];
  const totals = {};
  let samples = 0,
    failures = 0,
    writes = 0,
    timeouts = 0,
    peakRss = 0,
    result;
  let current;
  // 旧日志仍可查看采样规模，但缺失的观测值不能用默认值代替。
  if (start.quietMs === undefined && start.loadBudgetMs === undefined) {
    return {
      start: start.at,
      samples: records.filter((row) => row.event === 'D5_SAMPLE').length,
      status: '证据不足 · 旧日志缺少低谷和负载预算',
      incomplete: true,
    };
  }
  assert.equal(start.quietMs, 10000);
  assert.equal(start.loadBudgetMs, 20000);
  const metrics = {
    overruns: 0,
    minRecoveryMs: null,
    dispatched: 0,
    dispatchMaxMs: 0,
    worstWindowP95Ms: {},
  };
  for (const entry of records) {
    assert(!result, '结果之后出现了新的样本');
    if (entry.event === 'D5_RESULT') {
      result = entry;
      continue;
    }
    if (entry.event === 'D5_DAY') {
      assert.equal(entry.day, current);
      for (const field of [
        'expected',
        'invoices',
        'unique',
        'requests',
        'payments',
        'correct',
      ])
        assert.equal(entry[field], writes, entry.day + ' ' + field);
      assert.deepEqual(
        entry.stages.map((s) => s.stage).sort(),
        [
          '租约交接与到期流转',
          '拿房合同到期流转',
          '应收出账',
          '应付出账',
        ].sort(),
        '每日任务缺失、重复或名称不符',
      );
      assert(
        entry.stages.every((s) => s.attempts === 1 && s.finished === true),
      );
      days.push({ day: current, writes });
      writes = 0;
      current = undefined;
      continue;
    }
    assert.equal(entry.event, 'D5_SAMPLE');
    assert.equal(entry.windows, ++samples);
    const at = Date.parse(entry.at);
    assert(at > last && at - last <= 60000, '采样间隔异常 ' + entry.at);
    last = at;
    if (!current && days.length)
      assert.equal(
        Date.parse(entry.day) - Date.parse(days.at(-1).day),
        86400000,
      );
    current ??= entry.day;
    assert.equal(current, entry.day);
    for (const [key, count] of Object.entries({
      query: 70,
      write: 20,
      report: 10,
    })) {
      const group = entry.window[key];
      assert.equal(group.requests, count);
      assert(
        Number.isInteger(group.failures) &&
          group.failures >= 0 &&
          group.failures <= count,
      );
      assert(
        Number.isInteger(group.timeouts) &&
          group.timeouts >= 0 &&
          group.timeouts <= group.failures,
      );
      const total = (totals[key] ??= { requests: 0, failures: 0, timeouts: 0 });
      total.requests += count;
      total.failures += group.failures;
      total.timeouts += group.timeouts;
      failures += group.failures;
      timeouts += group.timeouts;
    }
    assert(
      Number.isFinite(entry.loadMs) && entry.loadMs >= 0,
      '缺少有效负载耗时',
    );
    assert(
      Number.isFinite(entry.recoveryMs) && entry.recoveryMs >= start.quietMs,
      '低谷不足 10 秒',
    );
    assert.equal(
      entry.overrunMs,
      Math.max(0, entry.loadMs - start.loadBudgetMs),
    );
    metrics.minRecoveryMs = Math.min(
      metrics.minRecoveryMs ?? Infinity,
      entry.recoveryMs,
    );
    if (entry.overrunMs > 0) metrics.overruns++;
    assert(Number.isInteger(entry.dispatched) && entry.dispatched >= 0);
    if (entry.dispatched)
      assert(
        entry.dispatchP95Ms >= 0 &&
          entry.dispatchMaxMs >= entry.dispatchP95Ms &&
          Number.isFinite(entry.dispatchP95Ms) &&
          Number.isFinite(entry.dispatchMaxMs),
      );
    metrics.dispatched += entry.dispatched;
    metrics.dispatchMaxMs = Math.max(
      metrics.dispatchMaxMs,
      entry.dispatchMaxMs ?? 0,
    );
    checkRoutes(entry.routes, 1, metrics.worstWindowP95Ms);
    writes += entry.window.write.requests - entry.window.write.failures;
    assert(Number.isFinite(entry.rssMiB) && entry.rssMiB >= 0);
    peakRss = Math.max(peakRss, entry.rssMiB);
    assert(
      entry.waiting === 0 &&
        entry.stalled === 0 &&
        entry.retries === 0 &&
        Number.isInteger(entry.connections) &&
        entry.connections >= 0 &&
        entry.connections <= start.poolMax,
    );
  }
  const summary = {
    start: start.at,
    last: new Date(last).toISOString(),
    samples,
    requests: samples * 100,
    failures,
    timeouts,
    peakRss,
    metrics,
    days,
    current,
    writes,
  };
  if (exitCode === undefined) {
    assert(now - last <= 90000, '超过 90 秒没有新样本或退出码');
    return { ...summary, status: '待测 · 运行中' };
  }
  assert.equal(exitCode, '0', '进程退出异常');
  assert(result && !current && days.length >= 4);
  assert.equal(result.rollovers, days.length - 1);
  assert.equal(result.requests, summary.requests);
  assert.equal(result.failures, failures);
  checkRoutes(result.routes, samples);
  assert.deepEqual(result.total, totals, '分组累计与逐窗统计不符');
  assert.equal(
    metrics.dispatched,
    days.reduce((sum, day) => sum + day.writes, 0),
  );
  assert.equal(metrics.dispatched, result.dispatched);
  assert.equal(metrics.dispatchMaxMs, result.dispatchMaxMs);
  assert.equal(metrics.overruns, result.overruns);
  assert(
    last - Date.parse(start.at) >= start.seconds * 1000 &&
      result.durationSeconds >= start.seconds,
  );
  assert(Number.isFinite(result.p95Ms) && result.p95Ms >= 0);
  assert(failures / summary.requests < 0.001 && result.p95Ms <= 2000);
  return { ...summary, status: '本机长稳通过', result };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dir = process.argv[2] ?? 'artifacts/acceptance6/soak';
  const exit = join(dir, 'exit-code');
  const code = existsSync(exit) ? readFileSync(exit, 'utf8').trim() : undefined;
  const summary = inspectSoak(readFileSync(join(dir, 'run.log'), 'utf8'), code);
  console.log(JSON.stringify(summary, null, 2));
  if (summary.incomplete) process.exitCode = 1;
  else if (!summary.result) process.exitCode = 2;
}
