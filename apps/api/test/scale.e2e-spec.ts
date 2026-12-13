import { SchedulerRegistry } from '@nestjs/schedule';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { OutboxDispatcher } from '../src/modules/events/outbox-dispatcher.service';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { createTestApp, createUser } from './helpers';
import { scales, seedScale, Scale } from './scale-fixture';

const scaleName = process.env.RENTAL_SCALE ?? 'small';
const benchmark = process.env.RENTAL_SCALE !== undefined;
const samples = benchmark ? 20 : 1;

/** 预热一次后串行请求，断言和造数不计入延迟。 */
async function measure(
  path: string,
  run: () => Promise<unknown>,
  expected: object,
  db: DataSource,
) {
  const durations: number[] = [];
  const queries = jest.spyOn(db.logger, 'logQuery');
  let maxSql = 0;
  try {
    for (let i = 0; i <= samples; i++) {
      queries.mockClear();
      const start = performance.now();
      const data = await run();
      const elapsed = performance.now() - start;
      expect(data).toMatchObject(expected);
      if (i > 0) {
        maxSql = Math.max(maxSql, queries.mock.calls.length);
        durations.push(elapsed);
      }
    }
  } finally {
    queries.mockRestore();
  }
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.ceil(samples * 0.95) - 1];
  const targetMs = path.startsWith('ledger/') ? 1000 : 300;
  if (benchmark) {
    console.log(
      `${scaleName} ${path} n=${samples} p50=${durations[Math.ceil(samples * 0.5) - 1].toFixed(1)}ms p95=${p95.toFixed(1)}ms SQL=${maxSql} target=${targetMs}ms ${p95 <= targetMs ? '达标' : '超时'}`,
    );
    expect(p95).toBeLessThanOrEqual(targetMs);
  }
}

/** 按租金 1200、水电各 20、每十户一户欠租、维修费 100 独立核算。 */
function workloads({ rooms, occupied, years }: Scale) {
  const total = occupied * (years * 12 + 2);
  const unpaid = occupied / 10;
  const receivable = occupied * 1240;
  const remaining = unpaid * 1200;
  const received = receivable - remaining;
  return {
    'bills/status-counts': {
      all: total,
      paid: total - unpaid,
      unpaid,
      overdue: unpaid,
      unverified: 0,
    },
    bills: { total },
    'bills?billingMonth=2025-12': { total: occupied * 3 },
    'ledger/overview?period=2025-12': {
      totalRoomCount: rooms,
      occupiedRoomCount: occupied,
      receivable,
      received,
      remaining,
      paid: 100,
      utilityDiff: occupied * 40,
      expectedReceivable: 0,
      depositNetPosition: occupied * 1200,
      grossProfit: receivable - rooms * 600 - 100,
      billProgress: { receivable, received, payable: 100, paid: 100 },
    },
  };
}

/** 把一笔已出账租金的交租日推迟到下月，原月不能补算预计租金，收款日期保持原值。 */
async function checkShiftedStatement(
  db: DataSource,
  occupied: number,
  read: (path: string) => Promise<unknown>,
) {
  await db.query(`UPDATE bill_statements SET "dueDate"='2025-12-31'
    WHERE id=(SELECT id FROM bills WHERE ref='2025-1-11')`);
  let loaded = 0;
  db.subscribers.push({
    listenTo: () => Bill,
    afterLoad: () => {
      loaded++;
    },
  });
  expect(await read('ledger/overview?period=2025-11')).toMatchObject({
    receivable: (occupied - 1) * 1200,
    received: occupied * 1200,
    expectedReceivable: 0,
  });
  expect(loaded).toBe(occupied);
  loaded = 0;
  expect(await read('ledger/overview?period=2025-12')).toMatchObject({
    receivable: occupied * 1240 + 1200,
    received: occupied * 1120,
    expectedReceivable: 0,
  });
  expect(loaded).toBe(occupied * 3 + 1);
}

it('多年经营数据的账单、实收、押金和利润与独立核算一致', async () => {
  if (!Object.hasOwn(scales, scaleName))
    throw new Error('RENTAL_SCALE 必须为 small、medium 或 large');
  const scale = scales[scaleName as keyof typeof scales];
  const app = await createTestApp();
  try {
    for (const job of app.get(SchedulerRegistry).getCronJobs().values())
      await job.stop();
    // 后台轮询会把额外事务计入被测请求的 SQL 数。
    await app.get(OutboxDispatcher).onApplicationShutdown();
    const db = app.get(DataSource);
    const { userId, headers } = await createUser(app, 'owner');
    await seedScale(db, userId, scale);
    const client = request(app.getHttpServer());
    const read = async (path: string): Promise<unknown> =>
      (
        await client
          .get('/api/v1/staff/' + path)
          .set(headers)
          .expect(200)
      ).body.data;
    for (const [path, expected] of Object.entries(workloads(scale))) {
      await measure(path, () => read(path), expected, db);
    }
    const keyword = encodeURIComponent('租客2025-' + scale.occupied);
    const filtered = 'bills/status-counts?keyword=' + keyword;
    expect(await read(filtered)).toEqual({
      all: 14,
      paid: 13,
      unpaid: 1,
      overdue: 1,
      unverified: 0,
    });
    expect(await read(filtered + '&excludeSource=PERIODIC')).toEqual({
      all: 0,
      unpaid: 0,
      paid: 0,
      overdue: 0,
      unverified: 0,
    });
    await checkShiftedStatement(db, scale.occupied, read);
  } finally {
    await app.close();
  }
}, 300000);
