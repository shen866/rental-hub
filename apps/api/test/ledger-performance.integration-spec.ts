import { LedgerService } from '../src/modules/ledger/ledger.service';
import { DataSource } from 'typeorm';
import { OutboxDispatcher } from '../src/modules/events/outbox-dispatcher.service';
import { operatingExpenses } from '../src/modules/expenses';
import {
  activateApartment,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
import { eventMonitor, sampleDeadline, endpoints } from './operation-metrics';

describe('台账性能回归', () => {
  it('慢轮结束后保留完整低谷，接口失败与超时独立计数', () => {
    expect(sampleDeadline(100, 19100)).toBe(30100);
    expect(sampleDeadline(100, 31400)).toBe(41400);
    const routes = endpoints();
    routes.observe('ledger', 10.2, false, false);
    routes.observe('ledger', 10001, true, true);
    routes.observe('rooms', 15, true, false);
    expect(routes.summary()).toMatchObject({
      ledger: {
        requests: 2,
        p50Ms: 11,
        p95Ms: 10001,
        maxMs: 10001,
        failures: 1,
        timeouts: 1,
      },
      rooms: { requests: 1, failures: 1, timeouts: 0 },
    });
  });
  it('按明细月份汇总到分，排除软删除、作废和未授权公寓', async () => {
    const app = await createTestApp();
    try {
      const { headers } = await createUser(app, 'owner');
      const apartment = enterFixture(app, headers);
      const db = app.get(DataSource);
      const [expense] = await db.query(
        `INSERT INTO expenses("apartmentId",source,"expenseCategory","occurredDate","billingDate","dueDate","periodStart","totalAmount","paidAmount",status)
VALUES($1,'MANUAL','维修费','2025-02-01','2025-02-01','2025-02-01','2025-02-01',500,0,'UNPAID') RETURNING id`,
        [apartment],
      );
      await db.query(
        `INSERT INTO expense_items("expenseId",category,name,amount,"periodStart","periodEnd","deletedAt") VALUES
($1,'UTILITY','水费',80.01,'2025-01-01','2025-01-31',NULL),
($1,'OTHER','维修',419.99,'2025-02-01','2025-02-28',NULL),
($1,'OTHER','删除',100,'2025-01-01','2025-01-31',now())`,
        [expense.id],
      );
      const jan = new Date('2025-01-01'),
        feb = new Date('2025-02-01');
      const january = () => operatingExpenses(db, [apartment], jan, feb, []);
      expect((await january()).get(apartment)).toMatchObject({
        payable: '80.01',
        utility: '80.01',
        rents: [],
      });
      expect(
        (
          await operatingExpenses(
            db,
            [apartment],
            feb,
            new Date('2025-03-01'),
            [],
          )
        ).get(apartment)?.payable,
      ).toBe('419.99');
      expect((await operatingExpenses(db, [], jan, feb, [])).size).toBe(0);
      await db.query("UPDATE expenses SET status='VOID' WHERE id=$1", [
        expense.id,
      ]);
      expect((await january()).size).toBe(0);
    } finally {
      await app.close();
    }
  });
  it('跨月更正时仅取指定原租单，原月无明细仍能去重', async () => {
    const app = await createTestApp();
    try {
      const { headers } = await createUser(app, 'owner');
      const apartment = enterFixture(app, headers);
      const master = await activateApartment(app, headers, apartment);
      const db = app.get(DataSource);
      const [original] = await db.query(
        `INSERT INTO expenses("masterLeaseId",source,"billKind","billingDate","dueDate","periodStart","totalAmount","paidAmount")
      VALUES ($1,'CONTRACT','RENT','2099-02-01','2099-02-01','2099-02-01',500,0) RETURNING id`,
        [master],
      );
      const jan = new Date('2099-01-01'),
        feb = new Date('2099-02-01');
      const read = async (start: Date, end: Date, ids: string[]) =>
        (await operatingExpenses(db, [apartment], start, end, ids)).get(
          apartment,
        )?.rents;
      expect(await read(jan, feb, [])).toBeUndefined();
      const rents = [
        {
          id: original.id,
          masterLeaseId: master,
          billKind: 'RENT',
          periodStart: '2099-02-01',
        },
      ];
      expect(await read(jan, feb, [original.id])).toEqual(rents);
      expect(await read(feb, new Date('2099-03-01'), [])).toEqual(rents);
    } finally {
      await app.close();
    }
  });
  it('押金不计经营收付，跨月冲正按上海时间归月，作废不抹去已发生现金', async () => {
    const app = await createTestApp();
    try {
      const { headers, userId } = await createUser(app, 'owner');
      const apartment = enterFixture(app, headers);
      const master = await activateApartment(app, headers, apartment);
      const db = app.get(DataSource);
      const [rent, deposit] = await db.query<{ id: string }[]>(
        `INSERT INTO expenses("masterLeaseId",source,"billingDate","dueDate","periodStart","totalAmount","paidAmount",status)
      VALUES ($1,'CONTRACT','2099-02-01','2099-02-01','2099-02-01',50,0,'VOID'),
      ($1,'DEPOSIT','2099-02-01','2099-02-01','2099-02-01',100,100,'PAID') RETURNING id`,
        [master],
      );
      await db.query(
        `INSERT INTO expense_items("expenseId",category,name,amount,"periodStart","periodEnd")
      VALUES ($1,'RENT','租金',50,'2099-02-01','2099-02-28'),($2,'DEPOSIT','押金',100,'2099-02-01','2099-02-28')`,
        [rent.id, deposit.id],
      );
      await db.query(
        `INSERT INTO disbursements("expenseId","paidById",amount,"paidAt",method)
      VALUES ($1,$3,50,'2099-01-31 23:59:59+08','CASH'),($1,$3,-50,'2099-02-01 00:00:00+08','CASH'),($2,$3,100,'2099-02-01 00:00:00+08','CASH')`,
        [rent.id, deposit.id, userId],
      );
      const ledger = app.get(LedgerService);
      expect(await ledger.overview('2099-01')).toMatchObject({ paid: 50 });
      expect(await ledger.overview('2099-02')).toMatchObject({
        paid: -50,
        payable: 0,
        billProgress: { payable: 0, paid: 0 },
      });
      expect(await ledger.cash({ period: '2099-02' })).toMatchObject({
        total: 1,
        items: [{ day: '2099-02-01', incoming: false, amount: -50 }],
      });
      // 仅有冲正和押金的月份，原始净额为零，经营实付仍为负。
      await db.query(
        `UPDATE disbursements SET "paidAt"='2099-03-01 00:00+08'
         WHERE "expenseId"=$1 AND amount<0`,
        [rent.id],
      );
      await db.query(
        `INSERT INTO disbursements("expenseId","paidById",amount,"paidAt",method)
         VALUES ($1,$2,50,'2099-03-01 00:00+08','CASH')`,
        [deposit.id, userId],
      );
      expect(await ledger.overview('2099-03')).toMatchObject({ paid: -50 });
    } finally {
      await app.close();
    }
  });
  it('跨窗口待投递事件只计一次延迟', async () => {
    const app = await createTestApp();
    try {
      await app.get(OutboxDispatcher).onApplicationShutdown();
      const { headers } = await createUser(app, 'owner');
      enterFixture(app, headers);
      const db = app.get(DataSource);
      const [event] = await db.query(
        `INSERT INTO outbox_events("eventType","aggregateType","aggregateId",payload,"createdAt") VALUES('disbursement.recorded','test','test','{}',now()-interval '2 seconds') RETURNING id`,
      );
      const read = eventMonitor(db);
      const sample = () => read('2025-01-01');
      expect((await sample()).oldestPendingMs).toBeGreaterThanOrEqual(2000);
      await db.query(
        `UPDATE outbox_events SET status='DISPATCHED',"dispatchedAt"="createdAt"::timestamptz+interval '2500 milliseconds' WHERE id=$1`,
        [event.id],
      );
      expect(await sample()).toMatchObject({
        dispatched: 1,
        dispatchP95Ms: 2500,
        dispatchMaxMs: 2500,
      });
      expect(await sample()).toMatchObject({
        dispatched: 0,
        dispatchP95Ms: null,
        dispatchMaxMs: null,
      });
    } finally {
      await app.close();
    }
  });
});
