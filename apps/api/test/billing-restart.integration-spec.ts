import { createTestApp, createUser, enterFixture } from './helpers';
import { BillingEngineService } from '../src/modules/bills';
import { ExpenseEngineService } from '../src/modules/expenses';
import { BillingAttempt } from '../src/shared/database/billing-attempt.entity';
import { DataSource } from 'typeorm';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import {
  Expense,
  ExpenseSource,
} from '../src/modules/expenses/entities/expense.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { createPaidLease } from './paid-lease.fixture';

it('停机跨过两个出账日，启动补齐两期租金和整租应付，同日再次重启保留原单与现金', async () => {
  jest.useFakeTimers({
    now: new Date('2026-01-01T12:00:00+08:00'),
    doNotFake: [
      'nextTick',
      'hrtime',
      'performance',
      'queueMicrotask',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout',
    ],
  });
  try {
    const app = await createTestApp();
    let leaseId: string, masterLeaseId: string;
    try {
      await app.get(DailyBillingJob).run();
      const { headers } = await createUser(app, 'owner');
      enterFixture(app, headers);
      leaseId = (
        await createPaidLease(app, headers, { startDate: '2026-01-01' })
      ).id;
      const db = app.get(DataSource).manager;
      await db.query(
        `UPDATE apartment_access SET "billingStart"='2026-01-01' WHERE "apartmentId"=current_setting('app.apartment_id')::uuid`,
      );
      masterLeaseId = (await db.findOneByOrFail(Lease, { id: leaseId }))
        .masterLeaseId;
      expect(await db.countBy(Bill, { leaseId, name: '房租' })).toBe(1);
      expect(
        await db.countBy(Expense, {
          masterLeaseId,
          source: ExpenseSource.CONTRACT,
        }),
      ).toBe(1);
    } finally {
      await app.close();
    }
    jest.setSystemTime(new Date('2026-03-01T00:01:00+08:00'));
    let firstIds: string[] | undefined;
    for (let restart = 0; restart < 2; restart++) {
      const boot = await createTestApp();
      try {
        for (let i = 0; i < 3; i++) await boot.get(DailyBillingJob).run();
        const db = boot.get(DataSource).manager;
        const rent = await db.find(Bill, {
          where: { leaseId, name: '房租' },
          order: { billingCycleStart: 'ASC' },
        });
        const cost = await db.find(Expense, {
          where: { masterLeaseId, source: ExpenseSource.CONTRACT },
          order: { periodStart: 'ASC' },
        });
        const cash = await db.findBy(Payment, { leaseId });
        expect(cash).toMatchObject([{ amount: 2000 }]);
        expect(rent.map((row) => row.totalAmount)).toEqual([1000, 1000, 1000]);
        expect(rent.map((row) => row.paidAmount)).toEqual([1000, 0, 0]);
        expect(cost.map((row) => row.totalAmount)).toEqual([3000, 3000, 3000]);
        const dates = ['2026-01-01', '2026-02-01', '2026-03-01'];
        expect(
          rent.map((row) => String(row.billingCycleStart).slice(0, 10)),
        ).toEqual(dates);
        expect(cost.map((row) => String(row.periodStart).slice(0, 10))).toEqual(
          dates,
        );
        const ids = [...rent, ...cost, ...cash].map((row) => row.id);
        if (firstIds) expect(ids).toEqual(firstIds);
        firstIds = ids;
        if (restart === 1)
          await verifyMidnightRetry(boot, leaseId, masterLeaseId);
      } finally {
        await boot.close();
      }
    }
  } finally {
    jest.useRealTimers();
  }
});

/** 上海凌晨仍处于前一 UTC 日期，人工重试必须能消除当天告警，失败时不能返回成功。 */
async function verifyMidnightRetry(
  app: Awaited<ReturnType<typeof createTestApp>>,
  leaseId: string,
  masterLeaseId: string,
) {
  const repo = app.get(DataSource).getRepository(BillingAttempt);
  const bills = app.get(BillingEngineService);
  const expenses = app.get(ExpenseEngineService);
  const data = {
    throughDate: '2026-03-01',
    error: 'Error billing-engine.service.js:232:38',
    generatedIds: [],
  };
  const bill = await repo.save({
    ...data,
    side: 'RECEIVABLE',
    targetId: leaseId,
  });
  const expense = await repo.save({
    ...data,
    side: 'PAYABLE',
    targetId: masterLeaseId,
  });
  for (const engine of [bills, expenses]) {
    expect(await engine.failures()).toMatchObject([
      { error: '系统处理出账时发生异常，请重试，若仍失败请联系管理员' },
    ]);
  }
  const fault = jest
    .spyOn(bills, 'billUpTo')
    .mockRejectedValueOnce(new Error('secret-789'));
  try {
    await expect(bills.retryFailure(bill.id)).rejects.toMatchObject({
      status: 503,
    });
    expect((await repo.findOneByOrFail({ id: bill.id })).resolvedAt).toBeNull();
  } finally {
    fault.mockRestore();
  }
  await bills.retryFailure(bill.id);
  await expenses.retryFailure(expense.id);
  expect(await bills.failures()).toEqual([]);
  expect(await expenses.failures()).toEqual([]);
  expect(await app.get(DataSource).manager.countBy(Payment, { leaseId })).toBe(
    1,
  );
}
