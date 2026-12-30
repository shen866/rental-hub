import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import { setTimeout as delay } from 'node:timers/promises';
import { SchedulerRegistry } from '@nestjs/schedule';
import request from 'supertest';
import { useApartmentRuntime } from './postgres.setup';
import { DataSource } from 'typeorm';
import { OutboxDispatcher } from '../src/modules/events/outbox-dispatcher.service';
import { scales, seedScale, Scale } from './scale-fixture';

interface PoolStats {
  options: { max: number };
  totalCount: number;
  idleCount: number;
  waitingCount: number;
}

function poolStats(db: DataSource) {
  return (db.driver as unknown as { master: PoolStats }).master;
}

it('连接池耗尽时存活探针可用，就绪探针和业务请求及时返回 503，释放后恢复', async () => {
  const app = await createTestApp();
  const db = app.get(DataSource);
  const pool = poolStats(db);
  const client = request(app.getHttpServer());
  const runners = Array.from({ length: pool.options.max }, () =>
    db.createQueryRunner(),
  );
  try {
    // 整分钟触发的预订和出账任务会占用等待队列，单独测量探针与业务请求。
    for (const job of app.get(SchedulerRegistry).getCronJobs().values())
      await job.stop();
    await app.get(OutboxDispatcher).onApplicationShutdown();
    const { headers } = await createUser(app, 'owner');
    enterFixture(app, headers);
    try {
      await Promise.all(runners.map((r) => r.connect()));
      const results = await Promise.allSettled(
        ['/api/health/ready', '/api/v1/staff/rooms', '/api/health'].map(
          (path) => client.get(path).set(headers).timeout(3500),
        ),
      );
      expect(
        results.map((r) =>
          r.status === 'fulfilled' ? r.value.status : String(r.reason),
        ),
      ).toEqual([503, 503, 200]);
      expect(pool.waitingCount).toBe(0);
    } finally {
      await Promise.all(runners.map((r) => r.release()));
    }
    await client.get('/api/health/ready').expect(200);
    await client.get('/api/v1/staff/rooms').set(headers).expect(200);
    expect(pool.idleCount).toBe(pool.totalCount);
  } finally {
    await app.close();
  }
});

const seconds = Number(process.env.RENTAL_LOAD_SECONDS ?? 0);
if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86400)
  throw new Error('RENTAL_LOAD_SECONDS 需为 0 至 86400 的整数');
beforeAll(() => useApartmentRuntime(undefined, seconds));
const scale = seconds ? scales.medium : scales.small;
const MiB = 1024 * 1024;
const waveIntervalMs = 800;
const sampleMs = 30000;
const heapBudgetMiB = 32;
const p95BudgetMs = 2000;

/** 每轮每条路由只访问一次，同一出口 IP 下保留真实限流。 */
function operations({ rooms, occupied, years }: Scale, apartmentId: string) {
  const bills = occupied * (12 * years + 2);
  return [
    ['rooms?pageSize=50', { total: rooms }],
    ['apartments/' + apartmentId, { id: apartmentId }],
    ['leases?pageSize=50', { total: occupied * years }],
    ['payments?pageSize=20', { total: bills - occupied / 10 }],
    ['payments/summary?period=2025-12', { amount: occupied * 1120 }],
    ['expenses/summary?period=2025-12', { totalPaid: 100 }],
    ['meter-readings/tasks?upcomingDays=5', { total: 0 }],
    ['reminders', { length: occupied + occupied / 10 }],
    ['bills/status-counts', { all: bills, unpaid: occupied / 10 }],
    ['bills?billingMonth=2025-12', { total: occupied * 3 }],
    [
      'ledger/overview?period=2025-12',
      {
        received: occupied * 1120,
        paid: 100,
        grossProfit: occupied * 1240 - rooms * 600 - 100,
      },
    ],
    ['tenants/', { success: true }],
  ] as const;
}

function memory() {
  const { rss, heapUsed } = process.memoryUsage();
  return { rss: Math.round(rss / MiB), heap: Math.round(heapUsed / MiB) };
}

function percentile95(samples: number[]) {
  return samples.sort((a, b) => a - b)[Math.ceil(samples.length * 0.95) - 1];
}

/** 在每个采样窗口结算延迟并清空数组，避免压测工具自身随运行时长累积数据。 */
async function runLoad(
  pool: PoolStats,
  users: number,
  wave: (index: number) => Promise<number[]>,
) {
  let peakQueue = 0;
  let peakConnections = 0;
  let peakHeap = 0;
  let peakRss = 0;
  const sampler = setInterval(() => {
    peakQueue = Math.max(peakQueue, pool.waitingCount);
    peakConnections = Math.max(peakConnections, pool.totalCount);
    const { rss, heap } = memory();
    peakRss = Math.max(peakRss, rss);
    peakHeap = Math.max(peakHeap, heap);
  }, 20);

  try {
    await wave(0);
    if (seconds && !global.gc)
      throw new Error('请使用 pnpm test:load 开启 GC 采样');
    global.gc?.();
    const baseline = memory();
    const start = performance.now();
    let last = start;
    let count = 0;
    let worstP95 = 0;
    const times: number[] = [];
    do {
      const before = performance.now();
      times.push(...(await wave(++count)));
      if (seconds)
        await delay(Math.max(0, waveIntervalMs - (performance.now() - before)));
      const now = performance.now();
      if (
        seconds &&
        (now - last >= sampleMs || now - start >= seconds * 1000)
      ) {
        global.gc?.();
        const p95 = percentile95(times);
        worstP95 = Math.max(p95, worstP95);
        console.log({
          seconds: Math.round((now - start) / 1000),
          requests: count * users,
          p95,
          ...memory(),
          peakQueue,
          peakConnections,
          peakHeap,
          peakRss,
          baseline,
        });
        times.length = 0;
        last = now;
      }
    } while (performance.now() - start < seconds * 1000);
    if (seconds) {
      global.gc?.();
      expect(memory().heap - baseline.heap).toBeLessThanOrEqual(heapBudgetMiB);
      expect(peakQueue).toBeGreaterThan(0);
      expect(worstP95).toBeLessThanOrEqual(p95BudgetMs);
    }
    return count + 1;
  } finally {
    clearInterval(sampler);
  }
}

it(
  '多用户轮换执行经营查询和事务写入，连接排队后可回收且账目一致',
  async () => {
    const app = await createTestApp();
    try {
      for (const job of app.get(SchedulerRegistry).getCronJobs().values())
        await job.stop();
      const db = app.get(DataSource);
      const pool = poolStats(db);
      const { headers } = await createUser(app, 'owner');
      enterFixture(app, headers);
      const [{ id }] = await db.query<{ id: string }[]>(
        'SELECT id FROM apartments',
      );
      const routes = operations(scale, id);
      const staff = await Promise.all(
        routes.map(() => createMember(app, headers, 'administrator')),
      );
      expect(new Set(staff.map((s) => s.userId)).size).toBe(routes.length);
      await seedScale(db, staff[0].userId, scale);
      const tenants = await db.query<{ id: string }[]>(
        'SELECT id FROM tenants ORDER BY id LIMIT $1',
        [staff.length],
      );
      const client = request(app.getHttpServer());
      const expected = new Map<string, string>();
      const writeCounts = new Map<string, number>();
      /** 等全部请求落定后再抛出失败，避免关闭应用时仍有事务在执行。 */
      async function wave(index: number) {
        const results = await Promise.allSettled(
          routes.map(async ([path, body], i) => {
            const user = (i + index) % staff.length;
            const start = performance.now();
            const prefix = '/api/v1/staff/' + path;
            const write = path === 'tenants/';
            const note = '并发验收' + index;
            const id = tenants[user].id;
            const call = write
              ? client.patch(prefix + id).send({ note })
              : client.get(prefix);
            const res = await call
              .set(staff[user].headers)
              .timeout(10000)
              .expect(200)
              .catch((cause: unknown) => {
                throw new Error(
                  '负载轮次 ' +
                    index +
                    '，接口 ' +
                    path.split('?')[0] +
                    '，耗时 ' +
                    Math.round(performance.now() - start) +
                    'ms，连接 ' +
                    pool.totalCount +
                    '，等待 ' +
                    pool.waitingCount,
                  { cause },
                );
              });
            const elapsed = Math.round(performance.now() - start);
            if ('length' in body)
              expect(res.body.data).toHaveLength(body.length);
            else expect(res.body.data).toMatchObject(body);
            if (write) {
              expected.set(id, note);
              writeCounts.set(id, (writeCounts.get(id) ?? 0) + 1);
            }
            return elapsed;
          }),
        );
        const failures: unknown[] = [];
        const times: number[] = [];
        for (const result of results) {
          if (result.status === 'rejected') failures.push(result.reason);
          else times.push(result.value);
        }
        if (failures.length)
          throw new AggregateError(failures, failures.map(String).join('\n'));
        return times;
      }
      const rounds = await runLoad(pool, staff.length, wave);
      await app.get(OutboxDispatcher).onApplicationShutdown();
      const saved = await db.query<{ id: string; note: string }[]>(
        'SELECT id,note FROM tenants WHERE id=ANY($1::uuid[])',
        [[...expected.keys()]],
      );
      expect(new Map(saved.map((t) => [t.id, t.note]))).toEqual(expected);
      expect(pool.waitingCount).toBe(0);
      expect(pool.idleCount).toBe(pool.totalCount);
      expect(pool.totalCount).toBeLessThanOrEqual(pool.options.max);

      // 一轮只有一次租客写入，含预热轮。逐人核对操作者和目标，避免串号及漏记。
      const audit = await db.query<
        { actorId: string; targetId: string; writes: number }[]
      >(`
        SELECT "actorId","targetId",count(*)::int AS writes FROM operation_audits
        WHERE "targetType"='Tenants' AND outcome='SUCCESS' GROUP BY 1,2`);
      expect(audit).toHaveLength(expected.size);
      for (const row of audit) {
        const index = tenants.findIndex((t) => t.id === row.targetId);
        expect(row.actorId).toBe(staff[index]?.userId);
        expect(row.writes).toBe(writeCounts.get(row.targetId));
      }
      expect(audit.reduce((total, row) => total + row.writes, 0)).toBe(rounds);
    } finally {
      await app.close();
    }
  },
  seconds * 1000 + 60000,
);
