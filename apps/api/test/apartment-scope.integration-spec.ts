import { SchedulerRegistry } from '@nestjs/schedule';
import { createApartmentPair } from './apartment-pair.fixture';
import { businessContext } from '../src/shared/database/business-context';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import { BillingEngineService } from '../src/modules/bills';
import {
  businessDateStart,
  businessToday,
} from '../src/common/utils/date.util';

describe('转换后公寓运行账号', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  beforeAll(async () => {
    pair = await createApartmentPair();
    for (const task of pair.app.get(SchedulerRegistry).getCronJobs().values())
      await task.stop();
  });
  afterAll(() => pair?.app.close());

  it('跨寓引用房东导致事务整体回滚，原合同与对方档案均保留', async () => {
    const { db, a, b } = pair;
    const create = () =>
      db.query<{ id: string }[]>(
        "INSERT INTO landlords(name) VALUES ('同名房东') RETURNING id",
      );
    const [[first], [second]] = await Promise.all([
      a.run(create),
      b.run(create),
    ]);
    await a.run(async () => {
      await db.query(
        `INSERT INTO master_leases("apartmentId","landlordId","startDate","endDate","rentAmount") VALUES ($1,$2,'2025-01-01','2028-01-01',100)`,
        [a.id, first.id],
      );
      await expect(
        db.transaction(async (manager) => {
          await manager.query("UPDATE landlords SET name='应回滚'");
          await manager.query('UPDATE master_leases SET "landlordId"=$1', [
            second.id,
          ]);
        }),
      ).rejects.toMatchObject({ code: '23503' });
      expect(await db.query('SELECT "landlordId" FROM master_leases')).toEqual([
        { landlordId: first.id },
      ]);
    });
    for (const [apt, record] of [
      [a, first],
      [b, second],
    ] as const)
      expect(
        await apt.run(() => db.query('SELECT id,name FROM landlords')),
      ).toEqual([{ id: record.id, name: '同名房东' }]);
  });

  it('同一连接发生 SQL 异常并回滚后，再次借用不能看到前一公寓', async () => {
    const { db, a, b } = pair;
    const runner = db.createQueryRunner();
    try {
      await runner.connect();
      for (const apt of [a, b]) {
        await runner.startTransaction();
        expect(await runner.query('SELECT id FROM apartments')).toEqual([]);
        await apt.run(() =>
          businessContext.getStore()!.authorizeAndBind(runner.manager),
        );
        expect(await runner.query('SELECT id FROM apartments')).toEqual([
          { id: apt.id },
        ]);
        await expect(runner.query('SELECT 1/0')).rejects.toMatchObject({
          code: '22012',
        });
        await runner.rollbackTransaction();
        expect(await runner.query('SELECT id FROM apartments')).toEqual([]);
      }
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('首寓应收阶段异常不阻塞下一寓，重试只补失败阶段', async () => {
    const { app, db, a, b } = pair;
    const [first, second] = [a.id, b.id].sort();
    const engine = app.get(BillingEngineService);
    const job = app.get(DailyBillingJob);
    const today = businessDateStart();
    const day = businessToday();
    const stages = () =>
      db.query(
        'SELECT "apartmentId",attempts,"finishedAt" IS NOT NULL AS done FROM apartment_jobs WHERE day=$1 AND stage=$2 ORDER BY "apartmentId"',
        [day, '应收出账'],
      );
    const failure = jest
      .spyOn(engine, 'generateCurrentBills')
      .mockRejectedValueOnce(new Error('模拟单寓失败'));
    try {
      await job.run(today);
      expect(await stages()).toEqual([
        { apartmentId: first, attempts: 1, done: false },
        { apartmentId: second, attempts: 1, done: true },
      ]);
      await job.run(today);
      await job.run(today);
      expect(await stages()).toEqual([
        { apartmentId: first, attempts: 2, done: true },
        { apartmentId: second, attempts: 1, done: true },
      ]);
      expect(failure).toHaveBeenCalledTimes(3);
    } finally {
      failure.mockRestore();
    }
  });
});
