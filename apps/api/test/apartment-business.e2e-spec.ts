import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { unzipSync } from 'fflate';
import * as XLSX from 'xlsx';
import { DataSource } from 'typeorm';
import {
  businessContext,
  systemContext,
} from '../src/shared/database/business-context';
import { runApartmentStage } from '../src/daily-billing/apartment-stages';
import { DomainEventBus } from '../src/modules/events/domain-event-bus.service';
import { OutboxDispatcher } from '../src/modules/events/outbox-dispatcher.service';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import {
  businessDateStart,
  businessToday,
  startOfDay,
} from '../src/common/utils/date.util';
import { useApartmentRuntime } from './postgres.setup';
import { createTestApp } from './helpers';

describe('受限账号逐寓经营', () => {
  let app: INestApplication;
  const base = '/api/v1/staff/';
  const client = () => request(app.getHttpServer());
  const password = 'BusinessPass123';
  const startDate = businessToday();
  const requestId = randomUUID();
  let account: string;
  beforeAll(async () => {
    await useApartmentRuntime();
    app = await createTestApp(false);

    const user = {
      account: '13900000003',
      username: '经办人',
      password,
      confirmPassword: password,
    };
    await client().post('/api/v1/setup').send(user).expect(201);
    account = (
      await client()
        .post(base + 'auth/login')
        .send(user)
        .expect(201)
    ).body.data.accessToken;
  });
  afterAll(async () => {
    await app?.close();
  });
  /** 同房号、同手机号、同一幂等键建立互相独立的真实合同及收款。 */
  async function operate(amount: number, takeover = startDate) {
    const { apartmentId } = (
      await client()
        .post(base + 'auth/apartments')
        .auth(account, { type: 'bearer' })
        .send({ name: '同名', address: amount + '号', requestId: randomUUID() })
        .expect(201)
    ).body.data;
    const { apartmentToken: token, membershipId } = (
      await client()
        .post(base + 'auth/apartment-session')
        .auth(account, { type: 'bearer' })
        .send({ apartmentId })
        .expect(201)
    ).body.data;
    const get = (path: string) =>
      client()
        .get(base + path)
        .auth(token, { type: 'bearer' });
    const post = (path: string, data: object) =>
      client()
        .post(base + path)
        .auth(token, { type: 'bearer' })
        .send(data);
    const create = async (path: string, data: object) => {
      const result = await post(path, data);
      expect([result.status, result.body.message]).toEqual([201, undefined]);
      return result.body.data;
    };
    await post('apartments', { name: '禁止', address: '测试' }).expect(404);
    const [room] = await create('apartments/' + apartmentId + '/rooms/batch', {
      rooms: [{ roomNo: '301' }],
    });
    const landlord = await create('landlords', {
      name: '同名房东',
      phone: '13900000011',
    });
    await create('master-leases', {
      apartmentId,
      landlordId: landlord.id,
      confirmTakeover: true,
      startDate: takeover,
      endDate: '2100-12-31',
      rentStartDate: takeover,
      rentCycle: 'MONTHLY',
      rentAmount: 1300,
      depositAmount: amount / 2,
    });
    const lease = await create('leases', {
      roomId: room.id,
      tenant: { name: '房客' + amount, phone: '13900000012' },
      startDate,
      endDate: '2099-12-31',
      rentAmount: amount,
      rentCycle: 'MONTHLY',
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      roomDepositAmount: amount / 10,
      initialWaterReading: 0,
      initialPowerReading: 0,
      autoRenew: false,
    });
    const [expense] = await businessContext.run(
      systemContext(apartmentId, 0),
      () =>
        app
          .get(DataSource)
          .query(`SELECT id FROM expenses WHERE source='DEPOSIT'`),
    );
    await create('expenses/' + expense.id + '/pay', {
      requestId: randomUUID(),
      amount: amount / 2,
      method: 'CASH',
    });
    const card = async () =>
      (
        await client()
          .get(base + 'auth/apartment-summaries')
          .query({ membershipIds: membershipId })
          .auth(account, { type: 'bearer' })
          .expect(200)
      ).body.data[0];
    const before = await card();
    const due = (await get('bills/statements?view=COLLECTIBLE').expect(200))
      .body.data;
    expect(due.total).toBeGreaterThan(0);
    const page = (await get('bills?pageSize=1').expect(200)).body.data;
    const expectedRoom = {
      id: room.id,
      apartment: { id: apartmentId, name: '同名' },
    };
    expect(page.items[0].lease.room).toMatchObject(expectedRoom);
    expect(due.items[0].fees[0].lease.room).toMatchObject(expectedRoom);
    expect(before).toMatchObject({
      apartmentId,
      rooms: 1,
      vacant: 0,
      plannedCheckouts: 0,
      unavailable: [],
      collectibleCount: due.total,
      collectibleAmount: amount + amount / 10,
    });
    const receipt = { requestId, amount, method: 'CASH' };
    const collect = 'leases/' + lease.id + '/payments';
    const [payment] = await create(collect, receipt);
    await create(collect, receipt);
    expect((await card()).collectibleAmount).toBe(amount / 10);
    expect(
      (await post(collect, { ...receipt, amount: amount - 1 })).status,
    ).toBeGreaterThanOrEqual(400);
    await create(collect, {
      ...receipt,
      requestId: randomUUID(),
      amount: amount / 10,
    });
    const summary = (await get('dashboard/summary').expect(200)).body.data;
    expect(
      (await get('dashboard/summary?apartmentId=' + randomUUID()).expect(200))
        .body.data,
    ).toEqual(summary);
    expect(summary.rooms).toContainEqual({ status: 'OCCUPIED', count: 1 });
    expect(summary.leases).toContainEqual(
      expect.objectContaining({ status: 'ACTIVE', count: 1 }),
    );
    expect(summary.statements).toContainEqual({
      view: 'COLLECTIBLE',
      count: 0,
      amount: 0,
    });
    expect(summary.statements).toContainEqual(
      expect.objectContaining({ view: 'PAID', amount: amount + amount / 10 }),
    );
    const batch = await create('imports/migration/batches/draft', {});
    return {
      payment,
      card,
      create,
      get,
      post,
      room,
      lease,
      batch,
      amount,
      apartmentId,
      token,
    };
  }
  it('双实例出账、跨寓收退款、事件重放与跨日停用恢复', async () => {
    const a = await operate(2200),
      b = await operate(3100);
    const job = app.get(DailyBillingJob);
    const db = app.get(DataSource);
    const otherInstance = await createTestApp();
    try {
      await Promise.all([
        job.run(businessDateStart()),
        otherInstance.get(DailyBillingJob).run(businessDateStart()),
      ]);
    } finally {
      await otherInstance.close();
    }
    await job.run(businessDateStart());
    const ids = [a.apartmentId, b.apartmentId];
    const jobs = await db.query(
      'SELECT * FROM apartment_jobs WHERE "apartmentId"=ANY($1)',
      [ids],
    );
    expect(jobs).toHaveLength(8);
    expect(
      jobs.every(
        (j: { finishedAt: Date; attempts: number }) =>
          j.finishedAt && j.attempts === 1,
      ),
    ).toBe(true);
    // 两个真实连接池同时运行下一业务日，再由新实例验证已完成阶段不被重领。
    for (const [own, billingLeadDays] of [
      [a, 30],
      [b, 0],
    ] as const) {
      await client()
        .patch(base + 'apartment-admin/settings')
        .auth(own.token, { type: 'bearer' })
        .send({
          billingLeadDays,
          meterReadingReminderDays: 0,
          skipWorkOrderAcceptance: false,
        })
        .expect(200);
    }
    const nextDay = new Date(businessDateStart().getTime() + 86_400_000);
    const second = await createTestApp();
    try {
      await Promise.all([
        job.run(nextDay),
        second.get(DailyBillingJob).run(nextDay),
      ]);
    } finally {
      await second.close();
    }
    const restarted = await createTestApp();
    try {
      await restarted.get(DailyBillingJob).run(nextDay);
    } finally {
      await restarted.close();
    }
    expect(
      await db.query(
        'SELECT 1 FROM apartment_jobs WHERE "apartmentId"=ANY($1) AND attempts=1 AND "finishedAt" IS NOT NULL',
        [ids],
      ),
    ).toHaveLength(16);
    for (const [own, expected] of [
      [a, 1],
      [b, 0],
    ] as const) {
      await businessContext.run(systemContext(own.apartmentId, 0), async () => {
        expect(
          await db.query(
            `SELECT id FROM bills WHERE "leaseId"=$1 AND source='PERIODIC' AND category='RENT'`,
            [own.lease.id],
          ),
        ).toHaveLength(expected);
      });
    }
    const statement = async (apartmentId: string) => {
      const [row] = await businessContext.run(
        systemContext(apartmentId, 0),
        () => db.query('SELECT id FROM bill_statements LIMIT 1'),
      );
      return row.id;
    };
    const mixed = randomUUID();
    await a
      .post('leases/' + a.lease.id + '/payments', {
        requestId: mixed,
        amount: 10,
        method: 'CASH',
        statementIds: [
          await statement(a.apartmentId),
          await statement(b.apartmentId),
        ],
      })
      .expect(400);
    const [tenant] = await businessContext.run(
      systemContext(b.apartmentId, 0),
      () => db.query('SELECT id FROM tenants'),
    );
    await businessContext.run(systemContext(a.apartmentId, 0), async () => {
      expect(
        await db.query('SELECT 1 FROM cash_request_ids WHERE "requestId"=$1', [
          mixed,
        ]),
      ).toHaveLength(0);
      const [lease] = await db.query('SELECT ref FROM leases WHERE id=$1', [
        a.lease.id,
      ]);
      const [batch] = await db.query(
        'SELECT "fileName" FROM import_batches WHERE id=$1',
        [a.batch.id],
      );
      const handover = {
        batchId: a.batch.id,
        cutoffDate: startDate,
        leaseRef: lease.ref,
        sourceName: batch.fileName,
      };
      await db.query('SELECT save_lease_import_handover($1,$2)', [
        a.lease.id,
        handover,
      ]);
      expect(
        await db.query(
          'SELECT jsonb_strip_nulls(details) AS details FROM lease_import_details WHERE "leaseId"=$1',
          [a.lease.id],
        ),
      ).toEqual([{ details: handover }]);
      await db.query('SELECT save_lease_import_handover($1,NULL)', [
        a.lease.id,
      ]);
      const target = randomUUID();
      const execute = jest.fn((failed?: ReadonlySet<string>) =>
        Promise.resolve(failed?.has(target) ? [] : [target]),
      );
      const run = () => runApartmentStage(db, startDate, 'retry', execute);
      expect(await run()).toBe(false);
      await Promise.all([run(), run()]);
      expect(execute).toHaveBeenCalledTimes(2);
      expect(execute).toHaveBeenLastCalledWith(new Set([target]));
      await expect(
        db.query('UPDATE leases SET "tenantId"=$1 WHERE id=$2', [
          tenant.id,
          a.lease.id,
        ]),
      ).rejects.toMatchObject({ code: '23503' });
    });
    const refund = { requestId: randomUUID(), amount: 50, method: 'CASH' };
    const path = 'payments/' + a.payment.id + '/refunds';
    const balances = () =>
      Promise.all(
        [a, b].map((own) =>
          businessContext.run(systemContext(own.apartmentId, 0), () =>
            db.query(
              'SELECT id,amount FROM payments UNION ALL SELECT id,amount FROM payment_refunds ORDER BY id',
            ),
          ),
        ),
      );
    const beforeRefund = await balances();
    await b.post(path, refund).expect(404);
    expect(await balances()).toEqual(beforeRefund);
    await a.post(path, refund).expect(201);
    const cash = 'ledger/cash?period=' + startDate.slice(0, 7);
    const entries = (await a.get(cash).expect(200)).body.data;
    expect(entries.total).toBe(2);
    expect(entries.items).toEqual(
      expect.arrayContaining(
        [2200, -50].map((amount) => ({
          amount,
          incoming: true,
          day: startDate,
        })),
      ),
    );
    expect((await b.get(cash).expect(200)).body.data).toEqual({
      total: 1,
      items: [{ amount: 3100, incoming: true, day: startDate }],
    });
    expect(
      (await a.get(cash + '&pageSize=1&page=3').expect(200)).body.data,
    ).toEqual({ total: 2, items: [] });
    const overview = 'ledger/overview?period=' + startDate.slice(0, 7);
    expect((await a.get(overview).expect(200)).body.data.received).toBe(2150);
    expect((await b.get(overview).expect(200)).body.data.received).toBe(3100);
    const refunded = await a
      .get('ledger/cash/export?period=' + startDate.slice(0, 7))
      .expect(200);
    expect(refunded.text).toContain(startDate + ',经营实收,-50.00');
    expect(refunded.text).not.toContain('3100.00');
    const seen: string[] = [];
    const eventType = 'test.apartment-replay';
    const unsubscribe = app.get(DomainEventBus).subscribe(eventType, () => {
      seen.push(businessContext.getStore()!.apartmentId);
    });
    const eventId = randomUUID();
    await businessContext.run(systemContext(a.apartmentId, 0), () =>
      db.query(
        `INSERT INTO outbox_events (id,"eventType","aggregateType","aggregateId",payload,status,attempts)
       VALUES ($1,$2,'lease',$3,'{}','FAILED',5)`,
        [eventId, eventType, a.lease.id],
      ),
    );
    const replay = (id: string) =>
      client()
        .post(
          '/api/v1/platform/apartments/' +
            id +
            '/events/' +
            eventId +
            '/replay',
        )
        .auth(account, { type: 'bearer' });
    await b.post('outbox/' + eventId + '/replay', {}).expect(404);
    await replay(b.apartmentId).expect(404);
    await replay(a.apartmentId).expect(201);
    const dispatcher = app.get(OutboxDispatcher);
    for (let i = 0; i < 50 && !seen.length; i++) {
      await dispatcher.dispatchPending();
      if (!seen.length) await new Promise((resolve) => setTimeout(resolve, 30));
    }
    unsubscribe();
    expect(seen).toEqual([a.apartmentId]);
    expect(
      await db.query(
        `SELECT action,outcome,details->>'apartmentId' AS "apartmentId" FROM operation_audits WHERE scope='platform' AND "membershipId" IS NULL AND "targetId"=$1 ORDER BY outcome`,
        [eventId],
      ),
    ).toEqual(
      expect.arrayContaining([
        {
          action: 'outbox.replay',
          apartmentId: a.apartmentId,
          outcome: 'SUCCESS',
        },
        expect.objectContaining({
          outcome: 'FAILURE',
          action: expect.stringContaining('/replay'),
        }),
      ]),
    );
    const endpoint = '/api/v1/platform/apartments/' + a.apartmentId;
    const access = (enabled: boolean, expectedVersion: number) =>
      client()
        .patch(endpoint + '/access')
        .auth(account, { type: 'bearer' })
        .send({ enabled, expectedVersion, reason: '跨日停用' })
        .expect(200);
    const later = new Date(nextDay.getTime() + 86_400_000);
    const completed = (id: string) =>
      db.query(
        'SELECT stage FROM apartment_jobs WHERE "apartmentId"=$1 AND day=$2 AND "finishedAt" IS NOT NULL',
        [id, later.toISOString().slice(0, 10)],
      );
    await access(false, 0);
    await replay(a.apartmentId).expect(409);
    await job.run(later);
    expect(await completed(a.apartmentId)).toHaveLength(0);
    expect(await completed(b.apartmentId)).toHaveLength(4);
    await access(true, 1);
    await job.run(later);
    expect(await completed(a.apartmentId)).toHaveLength(0);
    await client()
      .put(endpoint + '/breaks/1/confirm')
      .auth(account, { type: 'bearer' })
      .send({ reason: '已核对遗漏期间' })
      .expect(200);
    await job.run(later);
    expect(await completed(a.apartmentId)).toHaveLength(4);
    await a.get(overview).expect(401);
    await b.get(overview).expect(200);
  });

  it('合同影像、导入模板、批次和经营导出按公寓隔离', async () => {
    const a = await operate(2200),
      b = await operate(3100);
    const db = app.get(DataSource);
    const pathToContracts = 'leases/' + a.lease.id + '/contracts';
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5XxOoAAAAASUVORK5CYII=',
      'base64',
    );
    const image = await client()
      .post(base + pathToContracts + '?side=TENANT')
      .auth(a.token, { type: 'bearer' })
      .attach('file', png, 'contract.png')
      .expect(201);
    const file = pathToContracts + '/' + image.body.data.id + '/file';
    expect((await a.get(file).expect(200)).body).toEqual(png);
    await b.get(file).expect(404);
    const operator = randomUUID();
    for (const own of [a, b]) {
      await businessContext.run(systemContext(own.apartmentId, 0), async () => {
        await db.query(
          `INSERT INTO import_plan_templates(operator,signature,headers,mapping)
          VALUES ($1,'same','[]',$2)`,
          [operator, JSON.stringify([own.amount])],
        );
      });
    }
    for (const own of [a, b]) {
      await businessContext.run(systemContext(own.apartmentId, 0), async () => {
        expect(
          await db.query(
            `SELECT mapping FROM import_plan_templates WHERE operator=$1`,
            [operator],
          ),
        ).toEqual([{ mapping: [own.amount] }]);
        await db.query('DELETE FROM import_plan_templates WHERE operator=$1', [
          operator,
        ]);
      });
    }
    for (const [own, other] of [
      [a, b],
      [b, a],
    ]) {
      const response = await own
        .get('imports/migration/export')
        .buffer(true)
        .parse((res, done) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const files = Object.values(unzipSync(response.body));
      expect(files).toHaveLength(1);
      const workbook = XLSX.read(files[0]);
      const csv = workbook.SheetNames.map((name) =>
        XLSX.utils.sheet_to_csv(workbook.Sheets[name]),
      ).join('\n');
      expect(csv).toContain('房客' + own.amount);
      expect(csv).not.toContain('房客' + other.amount);
      await client()
        .post(base + 'imports/migration/batches')
        .auth(other.token, { type: 'bearer' })
        .attach('file', Buffer.from(files[0]), 'wrong.xlsx')
        .expect(400);
      const batchPath = 'imports/migration/batches';
      const uploaded = (
        await client()
          .post(base + batchPath)
          .auth(own.token, { type: 'bearer' })
          .attach('file', Buffer.from(files[0]), 'own.xlsx')
          .expect(201)
      ).body.data;
      const url = batchPath + '/' + uploaded.id;
      await own.get(url + '/download').expect(200);
      await other.get(url + '/download').expect(404);
      await other.post(url + '/confirm', {}).expect(404);
      const clear = (token: string) =>
        client()
          .delete(base + url)
          .auth(token, { type: 'bearer' });
      await clear(other.token).expect(404);
      await own.get(url).expect(200);
      await clear(own.token).expect(200);
      await own.get(url).expect(404);
      await own.get('imports/model').expect(403);
      await own.get('leases/' + other.lease.id).expect(404);
      await own.get('imports/migration/batches/' + other.batch.id).expect(404);
      await own
        .get('imports/migration/batches/' + other.batch.id + '/download')
        .expect(404);
      await own.get('imports/migration/batches/' + own.batch.id).expect(200);
      const ledger = (
        await own
          .get('ledger/overview?period=' + startDate.slice(0, 7))
          .expect(200)
      ).body.data;
      expect(ledger.received).toBe(own.amount);
      const exported = await own
        .get('ledger/cash/export?period=' + startDate.slice(0, 7))
        .expect(200);
      expect(exported.text.trim().split('\r\n').slice(1)).toEqual([
        startDate + ',经营实收,' + own.amount + '.00',
      ]);
      expect(ledger.paid).toBe(0);
      expect(ledger.rows[0]).toMatchObject({
        tenantDepositNet: own.amount / 10,
        landlordDepositNet: own.amount / 2,
      });
      expect(
        ledger.rows.map((r: { apartmentId: string }) => r.apartmentId),
      ).toEqual([own.apartmentId]);
    }
  });
  it('待处理工单在分页前按预计完工时间排序', async () => {
    const a = await operate(2200);
    const task = {
      type: 'REPAIR',
      description: '维修水管',
      apartmentId: a.apartmentId,
      roomIds: [a.room.id],
      affectsRental: false,
    };
    const first = await a.create('work-orders', {
      ...task,
      expectedCompletionAt: '2098-01-01T00:00:00Z',
    });
    const second = await a.create('work-orders', {
      ...task,
      expectedCompletionAt: '2099-01-01T00:00:00Z',
    });
    for (const [index, order] of [first, second].entries()) {
      const res = await a
        .get('work-orders?scope=OPEN&pageSize=1&page=' + (index + 1))
        .expect(200);
      expect(res.body.data).toMatchObject({
        total: 2,
        items: [{ id: order.id }],
      });
    }
  });
  it('跨寓工单、换房与预订押金不能串用', async () => {
    const a = await operate(2200),
      b = await operate(3100);
    const db = app.get(DataSource);
    const repair = {
      type: 'REPAIR',
      description: '检修门锁',
      apartmentId: a.apartmentId,
      roomIds: [a.room.id],
      affectsRental: false,
      expectedCompletionAt: '2099-01-01T00:00:00Z',
    };
    await a
      .post('work-orders', { ...repair, roomIds: [a.room.id, b.room.id] })
      .expect(400);
    const missing = randomUUID();
    await a.post('work-orders', { ...repair, assigneeId: missing }).expect(400);
    const order = await a.create('work-orders', repair);
    expect(
      (await a.get('work-orders?assigneeId=' + missing).expect(200)).body.data
        .total,
    ).toBe(0);
    expect(
      (await a.get('work-orders?assigneeId=' + order.assigneeId).expect(200))
        .body.data.total,
    ).toBe(1);
    expect((await a.get('work-orders').expect(200)).body.data.total).toBe(1);
    expect((await b.get('work-orders').expect(200)).body.data.total).toBe(0);
    await a
      .post('work-orders/' + order.id + '/transfer', {
        assigneeId: randomUUID(),
      })
      .expect(400);
    await b
      .post('work-orders/' + order.id + '/transfer', {
        assigneeId: order.assigneeId,
      })
      .expect(404);
    const crossMove = await a.post('leases/' + a.lease.id + '/transfer-plan', {
      handoverDate: startDate,
      targetRoomId: b.room.id,
    });
    expect([400, 404]).toContain(crossMove.status);
    await businessContext.run(systemContext(a.apartmentId, 0), async () => {
      expect(await db.query('SELECT 1 FROM lease_transfer_plans')).toHaveLength(
        0,
      );
      expect(
        await db.query('SELECT 1 FROM meters WHERE "roomId"=$1', [a.room.id]),
      ).toHaveLength(2);
      expect(
        await db.query('SELECT 1 FROM meters WHERE "roomId"=$1', [b.room.id]),
      ).toHaveLength(0);
    });
    const bookingKey = randomUUID();
    const bookingIds = new Set<string>();
    for (const own of [a, b]) {
      const [room] = await own.create(
        'apartments/' + own.apartmentId + '/rooms/batch',
        { rooms: [{ roomNo: '302' }] },
      );
      const booking = {
        requestId: bookingKey,
        contactName: '预订人',
        phone: '13900000016',
        roomId: room.id,
        checkInDate: startDate,
        depositAmount: 100,
        depositMethod: 'CASH',
      };
      const first = await own.create('bookings', booking);
      expect((await own.create('bookings', booking)).id).toBe(first.id);
      await own
        .post('bookings', { ...booking, depositAmount: 120 })
        .expect(409);
      bookingIds.add(first.id);
    }
    expect(bookingIds.size).toBe(2);
    const [bookingA, bookingB] = [...bookingIds];
    const deleteBooking = (token: string) =>
      client()
        .delete(base + 'bookings/' + bookingA)
        .auth(token, { type: 'bearer' });
    await deleteBooking(b.token).expect(404);
    await deleteBooking(a.token).expect(200);
    await businessContext.run(systemContext(b.apartmentId, 0), async () => {
      expect(await db.query('SELECT id FROM bookings')).toEqual([
        { id: bookingB },
      ]);
    });
  });
  it('计划退房与到期结算分别计数，同房多期抄表逐项核对', async () => {
    const day = (n: number) =>
      startOfDay(startDate).add(n, 'day').format('YYYY-MM-DD');
    const a = await operate(800, day(-90));
    const rooms = await a.create(
      'apartments/' + a.apartmentId + '/rooms/batch',
      {
        rooms: Array.from({ length: 10 }, (_, i) => ({
          roomNo: String(401 + i),
        })),
      },
    );
    for (const i of [0, 1, 2, 3]) {
      const lease = await a.create('leases', {
        roomId: rooms[i].id,
        tenant: { name: '房客' + i, phone: '1390000002' + i },
        startDate: day(i === 0 ? -70 : -3),
        endDate: i === 3 ? day(-1) : day(90),
        rentAmount: 800,
        rentCycle: 'MONTHLY',
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        roomDepositAmount: 0,
        initialWaterReading: 0,
        initialPowerReading: 0,
        autoRenew: false,
      });
      if (i === 0) {
        await app.get(DailyBillingJob).run(businessDateStart());
        expect(await a.card()).toMatchObject({
          collectibleCount: 3,
          collectibleAmount: 2400,
        });
        const pay = (amount: number) =>
          a.create('leases/' + lease.id + '/payments', {
            requestId: randomUUID(),
            amount,
            method: 'CASH',
          });
        await pay(1400);
        expect(await a.card()).toMatchObject({
          collectibleCount: 2,
          collectibleAmount: 1000,
        });
        const rows = (
          await a.get('bills/statements?view=COLLECTIBLE').expect(200)
        ).body.data;
        expect(
          rows.items.map(
            (s: { collectibleAmount: number }) => s.collectibleAmount,
          ),
        ).toEqual(expect.arrayContaining([800, 200]));
        await pay(200);
        expect(await a.card()).toMatchObject({
          collectibleCount: 1,
          collectibleAmount: 800,
        });
      }
      if (i < 3)
        await a.create('leases/' + lease.id + '/checkout-plan', {
          terminateDate: day(i === 0 ? 7 : i - 1),
          terminationReason: 'LANDLORD',
        });
    }
    const read = async (path: string) =>
      (await a.get(path).expect(200)).body.data;
    const tasks = await read('meter-readings/tasks?upcomingDays=5');
    expect(
      tasks.items.filter((t: { roomId: string }) => t.roomId === rooms[0].id),
    ).toHaveLength(2);
    expect(await a.card()).toMatchObject({
      rooms: 11,
      vacant: 6,
      plannedCheckouts: 3,
      readingTasks: tasks.total,
    });
    expect((await read('rooms?status=VACANT')).total).toBe(6);
    expect((await read('leases?activity=CHECKOUT_PLANNED')).total).toBe(3);
    expect(
      (await read('reminders')).filter(
        (item: { type: string }) => item.type === 'CHECKOUT_PENDING',
      ),
    ).toHaveLength(1);
  });
});
