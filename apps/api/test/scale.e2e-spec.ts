import { expenseMonthAuditSql } from './expense-month-audit';
import {
  createApartment,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import { SchedulerRegistry } from '@nestjs/schedule';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { OutboxDispatcher } from '../src/modules/events/outbox-dispatcher.service';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { scales, seedScale, Scale, appendPaidExpenses } from './scale-fixture';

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
      if (path === 'reminders') {
        const reminders = data as { type: string }[];
        expect({
          overdue: reminders.filter((r) => r.type === 'OVERDUE').length,
          expiring: reminders.filter((r) => r.type === 'LEASE_EXPIRING').length,
        }).toMatchObject(expected);
      } else if (path === 'bills/pending-by-lease') {
        const rows = data as { pending: number }[];
        expect({
          count: rows.length,
          remaining: rows.reduce((sum, r) => sum + r.pending, 0),
        }).toMatchObject(expected);
      } else expect(data).toMatchObject(expected);
      if (i > 0) {
        // 单独统计业务 SQL，排除每条独立语句的事务与身份绑定。
        const business = queries.mock.calls.filter(
          ([sql]) =>
            !/^\s*(START TRANSACTION|COMMIT|SELECT set_config|SELECT 1 FROM apartment_access|SELECT m\.pinned,p\.id AS "roleId"|SELECT 1 FROM users WHERE id=|SELECT 1 FROM apartment_members)/i.test(
              sql,
            ),
        );
        maxSql = Math.max(maxSql, business.length);
        durations.push(elapsed);
      }
    }
  } finally {
    queries.mockRestore();
  }
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.ceil(samples * 0.95) - 1];
  expect(maxSql).toBeLessThanOrEqual(
    path.startsWith('ledger/') ? 15 : path === 'reminders' ? 14 : 10,
  );
  const targetMs = path.startsWith('ledger/')
    ? 1000
    : path === 'reminders'
      ? 500
      : 300;
  if (benchmark) {
    console.log(
      `${scaleName} ${path} n=${samples} p50=${durations[Math.ceil(samples * 0.5) - 1].toFixed(1)}ms p95=${p95.toFixed(1)}ms SQL=${maxSql} target=${targetMs}ms ${p95 <= targetMs ? '达标' : '超时'}`,
    );
    expect(p95).toBeLessThanOrEqual(targetMs);
  }
}

/** 按租金 1200、水电各 20、每十户一户欠租、维修费 100 独立核算。 */
function workloads(
  { rooms, occupied, years }: Scale,
  apartmentId: string,
  roomId: string,
) {
  const total = occupied * (years * 12 + 2);
  const unpaid = occupied / 10;
  const receivable = occupied * 1240;
  const remaining = unpaid * 1200;
  const received = receivable - remaining;
  return {
    'rooms?pageSize=50': { total: rooms },
    'rooms?pageSize=1&status=VACANT': { total: rooms - occupied },
    ['apartments/' + apartmentId]: { id: apartmentId },
    'leases?pageSize=50&activity=OCCUPIED&sortBy=roomNo': { total: occupied },
    'leases?pageSize=50': { total: occupied * years },
    'payments/summary?period=2025-12': { amount: received },
    'expenses/summary?period=2025-12': { totalPayable: 100, totalPaid: 100 },
    'expenses?view=TODO&pageSize=1': { total: 0 },
    'bills/pending-by-lease': { count: unpaid, remaining },
    ['ledger/rooms/' + roomId + '?period=2025-12']: {
      receivable: 1240,
      utilityDiff: 40,
    },
    'payments?pageSize=20': { total: total - unpaid },
    ['payments?paidFrom=2025-12-01&paidTo=2025-12-31&apartmentId=' +
    apartmentId]: { total: occupied * 3 - unpaid },
    'meter-readings/tasks?upcomingDays=5&pageSize=1000': { total: 0 },
    reminders: { overdue: unpaid, expiring: occupied },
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

/** 历任租约共用同一水表，缺失月份必须取当前租约的前后读数。 */
async function checkReadingGap(
  db: DataSource,
  read: (path: string) => Promise<unknown>,
  years: number,
) {
  await db.query(`UPDATE meter_readings r SET "deletedAt"=now()
FROM meters m JOIN rooms u ON m."roomId"=u.id
WHERE r."meterId"=m.id AND m.type='WATER' AND u."roomNo"='1' AND r.month='2025-11-01'`);
  expect(await read('meter-readings/tasks?pageSize=1000')).toMatchObject({
    total: 1,
    items: [
      {
        roomNo: '1',
        month: '2025-11',
        previousWaterMonth: '2025-10',
        previousWaterValue: (years * 12 - 2) * 5,
        nextWaterMonth: '2025-12',
        nextWaterValue: years * 12 * 5,
      },
    ],
  });
}

/** 同一时刻收款跨页按主键稳定排序，详情包含分摊且不泄露密码。 */
async function checkPaymentPage(
  db: DataSource,
  read: (path: string) => Promise<unknown>,
) {
  const ids = await db.query(
    'SELECT id FROM payments ORDER BY "paidAt" DESC,id DESC LIMIT 2 OFFSET 2',
  );
  const { items } = (await read('payments?pageSize=2&page=2')) as {
    items: object[];
  };
  expect(items).toMatchObject(ids);
  for (const item of items) {
    expect(item).toMatchObject({
      bill: expect.any(Object),
      allocations: [expect.any(Object)],
      recordedBy: expect.any(Object),
    });
    expect(item).not.toHaveProperty('recordedBy.passwordHash');
  }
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
    enterFixture(app, headers);
    await seedScale(db, userId, scale);
    const client = request(app.getHttpServer());
    const read = async (path: string): Promise<unknown> =>
      (
        await client
          .get('/api/v1/staff/' + path)
          .set(headers)
          .expect(200)
      ).body.data;
    const [{ id, apartmentId }] = await db.query<
      Array<{ id: string; apartmentId: string }>
    >(`SELECT id,"apartmentId" FROM rooms WHERE "roomNo"='1'`);
    const failures: unknown[] = [];
    for (const [path, expected] of Object.entries(
      workloads(scale, apartmentId, id),
    )) {
      try {
        await measure(path, () => read(path), expected, db);
      } catch (error) {
        failures.push(new Error(path, { cause: error }));
      }
    }
    if (failures.length)
      throw new AggregateError(failures, failures.map(String).join('\n'));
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
    await checkPaymentPage(db, read);
    await checkReadingGap(db, read, scale.years);
    await checkShiftedStatement(db, scale.occupied, read);
    const other = await createUser(app, 'creator');
    const second = await createApartment(app, other.headers);
    const smaller = { rooms: 30, occupied: 20, years: 1 };
    await second.run(() => seedScale(db, other.userId, smaller));
    const path = 'ledger/overview?period=2025-12';
    const [firstLedger, secondLedger] = await Promise.all([
      read(path),
      client
        .get('/api/v1/staff/' + path)
        .set(second.headers)
        .expect(200),
    ]);
    expect(firstLedger).toMatchObject({
      apartmentCount: 1,
      paid: 100,
      received: scale.occupied * 1120,
      rows: [{ apartmentId }],
    });
    expect(secondLedger.body.data).toMatchObject({
      apartmentCount: 1,
      paid: 100,
      received: smaller.occupied * 1120,
      rows: [{ apartmentId: second.id }],
    });
  } finally {
    await app.close();
  }
}, 300000);

if (process.env.RENTAL_EXPENSE_SCALE === '1')
  it('同月费用增长时台账仍按明细归期并保持固定查询预算', async () => {
    const app = await createTestApp();
    try {
      for (const job of app.get(SchedulerRegistry).getCronJobs().values())
        await job.stop();
      await app.get(OutboxDispatcher).onApplicationShutdown();
      const db = app.get(DataSource);
      const { userId, headers } = await createUser(app, 'owner');
      const apartmentId = enterFixture(app, headers);
      await seedScale(db, userId, { rooms: 100, occupied: 80, years: 1 });
      const api = request(app.getHttpServer());
      const path = 'ledger/overview?period=2025-12';
      let previous = 0;
      for (const count of [0, 1000, 5800, 13340, 172800]) {
        if (count)
          await appendPaidExpenses(
            db,
            apartmentId,
            userId,
            count - previous,
            '2025-12-05',
          );
        previous = count;
        const paid = 100 + count;
        await measure(
          path + ' +' + count,
          async () =>
            (
              await api
                .get('/api/v1/staff/' + path)
                .set(headers)
                .expect(200)
            ).body.data,
          {
            apartmentCount: 1,
            receivable: 99200,
            paid,
            payable: 60000 + paid,
            grossProfit: 99200 - 60000 - paid,
            utilityDiff: 3200,
            billProgress: { payable: paid, paid },
          },
          db,
        );
        expect(await db.query(expenseMonthAuditSql)).toEqual([]);
      }
    } finally {
      await app.close();
    }
  }, 300000);
