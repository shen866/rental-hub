import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** 只接收一次完整运行的日志，禁止拼接重启前后的样本。 */
export function inspectSoak(log, exitCode, now = Date.now()) {
  const records = log
    .split('\n')
    .slice(0, -1)
    .filter((line) => line.startsWith('{"event":"D5_'))
    .map((line) => JSON.parse(line));
  const start = records.shift();
  assert.equal(start?.event, 'D5_START');
  assert.equal(start.seconds, 259200);
  let last = Date.parse(start.at);
  const days = [];
  let samples = 0,
    failures = 0,
    writes = 0,
    timeouts = 0,
    peakRss = 0,
    result;
  let current;
  const metrics =
    start.quietMs === undefined
      ? undefined
      : {
          overruns: 0,
          minRecoveryMs: null,
          dispatched: 0,
          dispatchMaxMs: 0,
          worstWindowP95Ms: {},
        };
  if (metrics) {
    assert.equal(start.quietMs, 10000);
    assert.equal(start.loadBudgetMs, 20000);
  }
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
      assert.equal(new Set(entry.stages.map((s) => s.stage)).size, 4);
      assert(entry.stages.every((s) => s.attempts === 1 && s.finished));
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
      failures += group.failures;
      timeouts += group.timeouts;
    }
    if (metrics) {
      assert(entry.recoveryMs >= start.quietMs, '低谷不足 10 秒');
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
      for (const [path, count] of Object.entries({
        rooms: 30,
        leases: 20,
        bills: 20,
        'expenses/manual': 20,
        'ledger/overview': 10,
      })) {
        const route = entry.routes[path];
        assert.equal(route.requests, count, path);
        assert(
          route.p50Ms >= 0 &&
            route.p50Ms <= route.p95Ms &&
            route.p95Ms <= route.maxMs,
          path,
        );
        metrics.worstWindowP95Ms[path] = Math.max(
          metrics.worstWindowP95Ms[path] ?? 0,
          route.p95Ms,
        );
      }
    }
    writes += entry.window.write.requests - entry.window.write.failures;
    peakRss = Math.max(peakRss, entry.rssMiB);
    assert(
      entry.waiting === 0 &&
        entry.stalled === 0 &&
        entry.retries === 0 &&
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
  if (metrics) {
    assert.equal(
      metrics.dispatched,
      days.reduce((sum, day) => sum + day.writes, 0),
    );
    assert.equal(metrics.dispatched, result.dispatched);
    assert.equal(metrics.dispatchMaxMs, result.dispatchMaxMs);
    assert.equal(metrics.overruns, result.overruns);
  }
  assert(
    last - Date.parse(start.at) >= start.seconds * 1000 &&
      result.durationSeconds >= start.seconds,
  );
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
  if (!summary.result) process.exitCode = 2;
}
