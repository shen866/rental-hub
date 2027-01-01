import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import { DataSource, IsNull } from 'typeorm';
import { businessDateStart } from '../src/common/utils/date.util';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import { BillingEngineService } from '../src/modules/bills';
import { ExpenseEngineService } from '../src/modules/expenses';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { DomainEventBus } from '../src/modules/events/domain-event-bus.service';
import { DomainEventType } from '../src/modules/events/domain-event';
import { OutboxDispatcher } from '../src/modules/events/outbox-dispatcher.service';
import {
  OutboxEvent,
  OutboxStatus,
} from '../src/modules/events/outbox-event.entity';
import { BillingAttempt } from '../src/shared/database/billing-attempt.entity';
import { createPaidLease } from './paid-lease.fixture';

it('两个实例在同一公寓争用投递权，已完成和耗尽预算的事件不会重复消费', async () => {
  const app = await createTestApp();
  try {
    const first = app.get(OutboxDispatcher);
    await first.onApplicationShutdown();
    const other = await createTestApp();
    try {
      const second = other.get(OutboxDispatcher);
      await second.onApplicationShutdown();
      const owner = await createUser(app, 'owner');
      enterFixture(app, owner.headers);
      const repo = app.get(DataSource).getRepository(OutboxEvent);
      const eventType = 'test.claim';
      const write = (status: OutboxStatus, attempts: number) =>
        repo.save({
          eventType,
          aggregateType: 'test',
          aggregateId: randomUUID(),
          payload: {},
          status,
          attempts,
        });
      const sent = await write(OutboxStatus.DISPATCHED, 1);
      const exhausted = await write(
        OutboxStatus.FAILED,
        OutboxDispatcher.MAX_ATTEMPTS,
      );
      const pending = await write(OutboxStatus.PENDING, 0);
      const retry = await write(OutboxStatus.FAILED, 1);
      const seen: string[] = [];
      const competitors: number[] = [];
      other.get(DomainEventBus).subscribe(eventType, (_, meta) => {
        seen.push(meta.eventId);
      });
      app.get(DomainEventBus).subscribe(eventType, async (_, meta) => {
        seen.push(meta.eventId);
        // 第一个消费者尚未确认时，第二个连接池实际尝试领取同一批。
        competitors.push(await second.dispatchPending());
      });
      await first.dispatchPending();
      expect(competitors).toEqual([0, 0]);
      expect(seen.sort()).toEqual([pending.id, retry.id].sort());
      expect(await second.dispatchPending()).toBe(0);
      expect(await repo.findOneByOrFail({ id: sent.id })).toMatchObject({
        status: sent.status,
        attempts: 1,
      });
      expect(await repo.findOneByOrFail({ id: exhausted.id })).toMatchObject({
        status: exhausted.status,
        attempts: exhausted.attempts,
      });
      for (const row of [pending, retry])
        expect(await repo.findOneByOrFail({ id: row.id })).toMatchObject({
          status: OutboxStatus.DISPATCHED,
          attempts: row.attempts + 1,
        });
    } finally {
      await other.close();
    }
  } finally {
    await app.close();
  }
});

it('收款事件消费失败五次后并发重放，审计可追踪且不重复记账', async () => {
  const app = await createTestApp();
  try {
    const dispatcher = app.get(OutboxDispatcher);
    await dispatcher.onApplicationShutdown();
    const owner = await createUser(app, 'owner');
    enterFixture(app, owner.headers);
    const logs = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const errors = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const db = app.get(DataSource).manager;
    const lease = await createPaidLease(app, owner.headers);
    const apartmentId = enterFixture(app, owner.headers);
    const payments = await db.findBy(Payment, { leaseId: lease.id });
    expect(payments).toHaveLength(1);
    const event = await db.findOneByOrFail(OutboxEvent, {
      eventType: DomainEventType.PaymentRecorded,
    });
    const consume = jest.fn().mockRejectedValue(new Error('token=secret-789'));
    app
      .get(DomainEventBus)
      .subscribe(event.eventType, async (_payload, meta) => {
        if (meta.eventId === event.id) await consume();
      });
    for (let i = 0; i <= OutboxDispatcher.MAX_ATTEMPTS; i++)
      await dispatcher.dispatchPending();
    expect(consume).toHaveBeenCalledTimes(5);
    expect(
      await db.findOneByOrFail(OutboxEvent, { id: event.id }),
    ).toMatchObject({
      attempts: 5,
      status: OutboxStatus.FAILED,
      lastError: expect.stringContaining('Error'),
    });
    const failures = errors.mock.calls.filter(([line]) =>
      String(line).includes(event.id),
    );
    expect(failures).toHaveLength(OutboxDispatcher.MAX_ATTEMPTS);
    expect(failures.at(-1)?.[0]).toContain(
      'attempt=' + OutboxDispatcher.MAX_ATTEMPTS,
    );
    expect(failures.at(-1)?.[0]).toContain(event.eventType);
    expect(
      (await db.findOneByOrFail(OutboxEvent, { id: event.id })).lastError,
    ).not.toContain('secret-789');
    const viewer = await createMember(app, owner.headers, ['bill:view']);
    const path =
      '/api/v1/platform/apartments/' +
      apartmentId +
      '/events/' +
      event.id +
      '/replay';
    const list = (token: string) =>
      request(app.getHttpServer())
        .get('/api/v1/platform/failed-events')
        .auth(token, { type: 'bearer' });
    await request(app.getHttpServer())
      .post(path)
      .set(viewer.headers)
      .expect(403);
    await request(app.getHttpServer())
      .post(path)
      .auth(owner.token, { type: 'bearer' })
      .expect(403);
    await list(owner.token).expect(403);
    const admin = await createUser(app);
    await db.query('INSERT INTO system_admin ("userId") VALUES ($1)', [
      admin.userId,
    ]);
    const failed = await list(admin.token).expect(200);
    const row = failed.body.data.find((r: { id: string }) => r.id === event.id);
    expect(row).toMatchObject({
      id: event.id,
      apartmentId,
      eventType: event.eventType,
      attempts: 5,
      lastError: expect.stringContaining('Error'),
      suspended: false,
    });
    expect(row).not.toHaveProperty('payload');
    expect(row).not.toHaveProperty('aggregateId');
    expect(failed.text).not.toContain('secret-789');
    enterFixture(app, owner.headers);
    expect(
      await db.findOneByOrFail(OutboxEvent, { id: event.id }),
    ).toMatchObject({ status: OutboxStatus.FAILED, attempts: 5 });
    consume.mockResolvedValue(undefined);
    const replay = () =>
      request(app.getHttpServer())
        .post(path + '?token=secret-789')
        .auth(admin.token, { type: 'bearer' })
        .set('X-Request-Id', 'secret-789');
    const results = await Promise.all([replay(), replay()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    await dispatcher.onApplicationShutdown();
    expect(
      await db.findOneByOrFail(OutboxEvent, { id: event.id }),
    ).toMatchObject({
      status: OutboxStatus.DISPATCHED,
      attempts: 1,
      lastError: null,
    });
    await replay().expect(400);
    expect((await list(admin.token).expect(200)).text).not.toContain(event.id);
    expect(consume).toHaveBeenCalledTimes(6);
    expect(await db.findBy(Payment, { leaseId: lease.id })).toEqual(payments);
    const ids = results.map((r) => String(r.headers['x-request-id']));
    expect(new Set(ids).size).toBe(2);
    for (const id of ids)
      expect(logs).toHaveBeenCalledWith(
        expect.stringMatching(
          new RegExp(id + '.*' + admin.userId + '.*' + event.id),
        ),
      );
    expect(JSON.stringify([logs.mock.calls, errors.mock.calls])).not.toMatch(
      /secret-789|payload=|Bearer/,
    );
  } finally {
    jest.restoreAllMocks();
    await app.close();
  }
});

it('单份应收和应付失败后同日补跑，已成功对象不再执行，失败记录自动关闭', async () => {
  const app = await createTestApp();
  try {
    const job = app.get(DailyBillingJob);
    await job.run();
    const owner = await createUser(app, 'owner');
    enterFixture(app, owner.headers);
    await createPaidLease(app, owner.headers);
    await createPaidLease(app, owner.headers);
    jest
      .spyOn(app.get(BillingEngineService), 'billUpTo')
      .mockRejectedValueOnce(new Error('secret-789'));
    jest
      .spyOn(app.get(ExpenseEngineService), 'billExpensesUpTo')
      .mockRejectedValueOnce(new Error('secret-789'));
    const attempts = app.get(DataSource).getRepository(BillingAttempt);
    const today = businessDateStart();
    await job.run(today);
    const pending = await attempts.findBy({ resolvedAt: IsNull() });
    expect(pending.map((r) => r.side).sort()).toEqual([
      'PAYABLE',
      'RECEIVABLE',
    ]);
    expect(JSON.stringify(pending)).not.toContain('secret-789');
    const before = await attempts.find();
    expect(before.length).toBeGreaterThan(2);
    const previous = new Set(before.map((r) => r.id));
    await job.run(today);
    await job.run(today);
    expect(await attempts.countBy({ resolvedAt: IsNull() })).toBe(0);
    const added = (await attempts.find()).filter((r) => !previous.has(r.id));
    expect(added.map((r) => r.targetId).sort()).toEqual(
      pending.map((r) => r.targetId).sort(),
    );
  } finally {
    jest.restoreAllMocks();
    await app.close();
  }
});
