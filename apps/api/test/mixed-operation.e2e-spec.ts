import { expenseMonthAuditSql } from './expense-month-audit';
import {
  latency,
  endpoints,
  eventMonitor,
  loadBudgetMs,
  quietMs,
  sampleDeadline,
  waves,
  waveIntervalMs,
} from './operation-metrics';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import request from 'supertest';
import { useApartmentRuntime } from './postgres.setup';
import { appendPaidExpenses } from './scale-fixture';
import { DataSource } from 'typeorm';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import {
  activateApartment,
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
} from './helpers';

const seconds = Number(process.env.RENTAL_MIX_SECONDS ?? 0);
const prepaid = Number(process.env.RENTAL_MIX_EXPENSES ?? 0);
if (!Number.isInteger(prepaid) || prepaid < 0 || prepaid > 172800)
  throw new Error('RENTAL_MIX_EXPENSES 需为 0 至 172800 的整数');
const fullDuration = 72 * 3600;
if (!Number.isInteger(seconds) || seconds < 0 || seconds > fullDuration)
  throw new Error('RENTAL_MIX_SECONDS 必须为 0 到 259200 的整数');
if (seconds && !global.gc) throw new Error('长稳采样需要 --expose-gc');
const paths = {
  write: 'expenses/manual',
  ledger: 'ledger/overview',
  rooms: 'rooms',
  leases: 'leases',
  bills: 'bills',
} as const;
const base = '/api/v1/staff/';
const profile = [
  'rooms',
  'leases',
  'write',
  'bills',
  'ledger',
  'rooms',
  'write',
  'leases',
  'bills',
  'rooms',
] as const;
const stats = () => ({ requests: 0, failures: 0, timeouts: 0 });
const counters = () => ({ query: stats(), write: stats(), report: stats() });
type Counters = ReturnType<typeof counters>;
type Pool = {
  totalCount: number;
  idleCount: number;
  waitingCount: number;
  options: { max: number };
};
const mib = (bytes: number) => Math.round(bytes / 1024 / 1024);
const sample = (event: string, data: object) =>
  process.stdout.write(
    JSON.stringify({ event, at: new Date().toISOString(), ...data }) + '\n',
  );

async function prepare() {
  await useApartmentRuntime(undefined, seconds);
  const app = await createTestApp();
  try {
    const { headers, userId } = await createUser(app, 'owner');
    const apartmentId = enterFixture(app, headers);
    const api = request(app.getHttpServer());
    const day = businessToday();
    await activateApartment(app, headers, apartmentId, day);
    const batch = await api
      .post(base + 'apartments/' + apartmentId + '/rooms/batch')
      .set(headers)
      .send({
        rooms: Array.from({ length: 100 }, (_, i) => ({
          roomNo: String(101 + i),
        })),
      })
      .expect(201);
    expect(batch.body.data).toHaveLength(100);
    for (const room of batch.body.data.slice(0, 80)) {
      await api
        .post(base + 'leases')
        .set(headers)
        .send({
          roomId: room.id,
          tenant: { name: '长稳' + room.roomNo, phone: nextPhone() },
          startDate: day,
          endDate: startOfDay(day).add(1, 'year').format('YYYY-MM-DD'),
          rentAmount: 1000,
          rentCycle: 'MONTHLY',
          roomDepositAmount: 0,
          waterUnitPrice: 4,
          powerUnitPrice: 1,
          initialWaterReading: 0,
          initialPowerReading: 0,
        })
        .expect(201);
    }
    const staff: Awaited<ReturnType<typeof createMember>>[] = [];
    for (let n = 0; n < 5; n++)
      staff.push(await createMember(app, headers, 'administrator'));
    if (prepaid)
      await appendPaidExpenses(
        app.get(DataSource),
        apartmentId,
        userId,
        prepaid,
        day,
      );
    await app.get(DailyBillingJob).run();
    return { app, api, headers, apartmentId, staff };
  } catch (e) {
    await app.close();
    throw e;
  }
}

async function reconcile(db: DataSource, day: string, expected: number) {
  const [row] = await db.query(
    `SELECT count(*)::int AS invoices,count(DISTINCT e.id)::int AS unique,
 count(DISTINCT r."requestId")::int AS requests,count(d.id)::int AS payments,
 count(*) FILTER(WHERE e."paidAmount"=1 AND e."totalAmount"=1 AND d.amount=1 AND d."paidById"=e."recordedById" AND r."requestId"::text=e.note)::int AS correct
 FROM expenses e LEFT JOIN disbursements d ON d."expenseId"=e.id
 LEFT JOIN apartment_request_records r ON r."recordId"=e.id AND r.kind='expenses'
 WHERE e.payee='长稳验收' AND e."occurredDate"=$1`,
    [day],
  );
  const stages = await db.query<
    { stage: string; attempts: number; finished: boolean }[]
  >(
    'SELECT stage, attempts, "finishedAt" IS NOT NULL AS finished FROM apartment_jobs WHERE day=$1 ORDER BY stage',
    [day],
  );
  sample('D5_DAY', { day, expected, ...row, stages });
  expect(stages.map((s) => s.stage).sort()).toEqual(
    ['租约交接与到期流转', '拿房合同到期流转', '应收出账', '应付出账'].sort(),
  );
  for (const stage of stages)
    expect(stage).toMatchObject({ attempts: 1, finished: true });
  expect(row).toEqual({
    invoices: expected,
    unique: expected,
    requests: expected,
    payments: expected,
    correct: expected,
  });
}

it(
  'D5 五人混合经营、低谷采样、跨日任务和逐笔付款核对',
  async () => {
    const { app, api, headers, apartmentId, staff } = await prepare();
    try {
      enterFixture(app, headers);
      const db = app.get(DataSource);
      const [role] = await db.query<{ valid: boolean }[]>(
        'SELECT rolvaliduntil > now()+make_interval(secs=>$1) AS valid FROM pg_roles WHERE rolname=current_user',
        [seconds],
      );
      expect(role.valid).toBe(true);
      const pool = (db.driver as unknown as { master: Pool }).master;
      const [postgres] = await db.query(
        `SELECT current_setting('server_version') AS version, current_setting('max_connections') AS max_connections, current_setting('shared_buffers') AS shared_buffers`,
      );
      sample('D5_START', {
        seconds,
        prepaid,
        loadBudgetMs,
        quietMs,
        postgres,
        poolMax: pool.options.max,
        node: process.version,
        platform: process.platform,
        arch: process.arch,
      });
      const total = counters();
      const overall = latency();
      const allRoutes = endpoints();
      const readEvents = eventMonitor(db);
      let overruns = 0,
        dispatched = 0,
        dispatchMaxMs = 0;
      const firstDay = businessToday();
      let day = firstDay,
        dailyWrites = 0,
        windows = 0,
        rollovers = 0;
      const lowHeaps: number[] = [];
      let lowHeap = Infinity;
      let busyWindows = 0;
      const started = performance.now();
      let last = started;
      const hourMs = 3600000;
      let nextHour = started + hourMs;
      do {
        const current = businessToday();
        if (current !== day) {
          await reconcile(db, day, dailyWrites);
          expect(current).toBe(
            startOfDay(day).add(1, 'day').format('YYYY-MM-DD'),
          );
          day = current;
          dailyWrites = 0;
          rollovers++;
        }
        const period = day.slice(0, 7);
        const window = counters();
        const distribution = latency();
        const routes = endpoints();
        const ids: string[] = [];
        const errors = new Set<string>();
        const start = performance.now();
        // 每批五名员工各发一条，逐批轮换岗位。留出低谷，让连接归还和事件投递有可观测窗口。
        for (let wave = 0; wave < waves; wave++) {
          await Promise.all(
            staff.map(async (actor, user) => {
              const route =
                profile[(wave * 5 + ((user + Math.floor(wave / 2)) % 5)) % 10];
              const kind: keyof Counters =
                route === 'write'
                  ? 'write'
                  : route === 'ledger'
                    ? 'report'
                    : 'query';
              const count = window[kind];
              count.requests++;
              const id = route === 'write' ? randomUUID() : '';
              const path = paths[route];
              let failed = false,
                timeout = false;
              const begin = performance.now();
              try {
                const call =
                  route === 'write'
                    ? api.post(base + path).send({
                        apartmentId,
                        requestId: id,
                        note: id,
                        payee: '长稳验收',
                        amount: 1,
                        expenseCategory: '维修费',
                        occurredDate: day,
                        paid: true,
                        method: 'CASH',
                      })
                    : route === 'ledger'
                      ? api.get(base + path).query({ period })
                      : api.get(base + path).query({ pageSize: 20 });
                const res = await call.set(actor.headers).timeout(10000);
                if (res.status !== (id ? 201 : 200))
                  throw new Error(route + ' HTTP ' + res.status);
                const data = res.body.data;
                if (id) {
                  if (data.paidAmount !== 1 || !data.id)
                    throw new Error('付款响应异常');
                  ids.push(id);
                } else if (
                  route === 'ledger'
                    ? data.apartmentCount !== 1
                    : route === 'rooms'
                      ? data.total !== 100
                      : route === 'leases'
                        ? data.total !== 80
                        : !(data.total >= 80)
                )
                  throw new Error(route + ' 数据异常');
              } catch (error) {
                count.failures++;
                failed = true;
                timeout =
                  error instanceof Error && /timeout/i.test(error.message);
                if (timeout) count.timeouts++;
                errors.add(error instanceof Error ? error.message : '请求失败');
              } finally {
                const elapsed = performance.now() - begin;
                overall.add(elapsed);
                distribution.add(elapsed);
                routes.observe(path, elapsed, failed, timeout);
                allRoutes.observe(path, elapsed, failed, timeout);
              }
            }),
          );
          if (seconds && wave + 1 < waves)
            await wait(
              Math.max(
                0,
                start + (wave + 1) * waveIntervalMs - performance.now(),
              ),
            );
        }
        const finished = performance.now();
        const loadMs = Math.ceil(finished - start);
        if (loadMs > loadBudgetMs) overruns++;
        for (const key of ['query', 'write', 'report'] as const) {
          for (const metric of ['requests', 'failures', 'timeouts'] as const)
            total[key][metric] += window[key][metric];
        }
        dailyWrites += ids.length;
        const matching = await db.query<{ id: string }[]>(
          `SELECT r."requestId" AS id FROM apartment_request_records r JOIN expenses e ON e.id=r."recordId"
 JOIN disbursements d ON d."expenseId"=e.id WHERE r.kind='expenses' AND r."requestId"=ANY($1::uuid[]) AND d.amount=1 AND e."paidAmount"=1`,
          [ids],
        );
        expect(matching.map((r) => r.id).sort()).toEqual(ids.sort());
        if (seconds) {
          const deadline = sampleDeadline(start, finished);
          while (performance.now() < deadline)
            await wait(Math.ceil(deadline - performance.now()));
        }
        const recoveryMs = Math.floor(performance.now() - finished);
        const tasks = await readEvents(day);
        dispatched += tasks.dispatched;
        dispatchMaxMs = Math.max(dispatchMaxMs, tasks.dispatchMaxMs ?? 0);
        global.gc?.();
        const mem = process.memoryUsage();
        const heap = mib(mem.heapUsed);
        const now = performance.now();
        windows++;
        sample('D5_SAMPLE', {
          day,
          windows,
          loadMs,
          recoveryMs,
          overrunMs: Math.max(0, loadMs - loadBudgetMs),
          routes: routes.summary(),
          window,
          errors: [...errors],
          p95Ms: distribution.p95(),
          heapMiB: heap,
          rssMiB: mib(mem.rss),
          connections: pool.totalCount,
          idle: pool.idleCount,
          waiting: pool.waitingCount,
          ...tasks,
        });
        expect(
          Object.values(routes.summary()).reduce((n, v) => n + v.requests, 0),
        ).toBe(100);
        expect(now - last).toBeLessThanOrEqual(60000);
        last = now;
        expect(pool.waitingCount).toBe(0);
        expect(pool.totalCount).toBeLessThanOrEqual(pool.options.max);
        expect(tasks.stalled).toBe(0);
        if (
          new Date().getTime() - new Date(day + 'T00:00:00+08:00').getTime() >
          10 * 60000
        )
          expect(tasks.finished).toBe(4);
        expect(tasks.retries).toBe(0);
        if (seconds) {
          expect(recoveryMs).toBeGreaterThanOrEqual(quietMs);
          busyWindows =
            tasks.pending > 0 || pool.idleCount !== pool.totalCount
              ? busyWindows + 1
              : 0;
          expect(busyWindows).toBeLessThan(10);
          lowHeap = Math.min(lowHeap, heap);
        }
        if (seconds && now >= nextHour) {
          nextHour += hourMs;
          lowHeaps.push(lowHeap);
          lowHeap = Infinity;
          const recent = lowHeaps.slice(-6);
          if (
            recent.length === 6 &&
            recent.every((h, i) => i === 0 || h > recent[i - 1])
          )
            throw new Error(
              '连续六个小时低谷堆内存上升，请检查 ' + recent.join(','),
            );
        }
        if (!ids.length) throw new Error('无成功付款，请检查角色与接口');
      } while (performance.now() - started < seconds * 1000);
      await reconcile(db, day, dailyWrites);
      const failures = Object.values(total).reduce((n, x) => n + x.failures, 0);
      const requests = windows * 100;
      sample('D5_RESULT', {
        durationSeconds: Math.round((performance.now() - started) / 1000),
        requests,
        routes: allRoutes.summary(),
        overruns,
        dispatched,
        dispatchMaxMs,
        total,
        p95Ms: overall.p95(),
        failures,
        failureRate: failures / requests,
        rollovers,
      });
      expect([
        total.query.requests,
        total.write.requests,
        total.report.requests,
      ]).toEqual([windows * 70, windows * 20, windows * 10]);
      expect(failures / requests).toBeLessThan(0.001);
      expect(overall.p95()).toBeLessThanOrEqual(2000);
      if (seconds) {
        const [events] =
          await db.query(`SELECT count(*)::int AS recorded, count(*) FILTER (WHERE status='DISPATCHED' AND "dispatchedAt" IS NOT NULL)::int AS delivered
          FROM outbox_events WHERE "eventType"='disbursement.recorded'`);
        expect(events.recorded).toBe(
          total.write.requests - total.write.failures,
        );
        expect(events.delivered).toBe(events.recorded);
        expect(dispatched).toBe(events.delivered);
      }
      expect(await db.query(expenseMonthAuditSql)).toEqual([]);
      if (seconds === fullDuration) expect(rollovers).toBeGreaterThanOrEqual(3);
    } finally {
      await app.close();
    }
  },
  seconds * 1000 + 180000,
);
