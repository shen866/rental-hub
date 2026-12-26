import { expenseMonthAuditSql as audit } from './expense-month-audit';
import type { EntityManager } from 'typeorm';
import { MonthlyExpenseTotals1797638400028 } from '../src/database/migrations/1797638400028-MonthlyExpenseTotals';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { createApartmentPair } from './apartment-pair.fixture';
import { activateApartment } from './helpers';
import { migrationDatabase } from './postgres.setup';

async function record(
  m: EntityManager,
  apartment: string,
  user: string,
  amount: number,
) {
  const [{ id }] = await m.query<{ id: string }[]>(
    `INSERT INTO expenses("apartmentId",source,"expenseCategory","occurredDate","billingDate","dueDate","periodStart","totalAmount","paidAmount",status)
 VALUES ($1,'MANUAL','水费','2099-01-01','2099-01-01','2099-02-01','2099-01-01',$2,$2,'PAID') RETURNING id`,
    [apartment, amount],
  );
  await m.query(
    `INSERT INTO expense_items("expenseId",category,name,amount,"periodStart","periodEnd") VALUES ($1,'UTILITY','水费',$2,'2099-01-01','2099-01-31')`,
    [id, amount],
  );
  await m.query(
    `INSERT INTO disbursements("expenseId","paidById",amount,"paidAt",method) VALUES ($1,$2,$3,'2099-03-01 00:00:00+08','CASH')`,
    [id, user, amount],
  );
  return id;
}

describe('月度费用增量', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  beforeAll(async () => {
    pair = await createApartmentPair();
  });
  afterAll(() => pair?.app.close());
  it('同月并发、回滚与跨寓隔离，运行角色不能直接改汇总或重建', async () => {
    const { a, b, db, owner, app } = pair;
    const insert = (apt: typeof a, amount: number) =>
      apt.run(() =>
        db.transaction((m) => record(m, apt.id, owner.userId, amount)),
      );
    await Promise.all([insert(a, 10.01), insert(a, 20.02), insert(b, 90)]);
    const ledger = app.get(LedgerService);
    await a.run(async () => {
      await expect(
        db.transaction(async (m) => {
          await record(m, a.id, owner.userId, 300);
          throw new Error('撤销写入');
        }),
      ).rejects.toThrow('撤销写入');
      expect(await ledger.overview('2099-01')).toMatchObject({
        payable: 30.03,
        utilityDiff: -30.03,
        paid: 0,
      });
      expect(await ledger.overview('2099-02')).toMatchObject({
        billProgress: { payable: 30.03, paid: 30.03 },
      });
      expect(await ledger.overview('2099-03')).toMatchObject({ paid: 30.03 });
      expect(
        await db.query('SELECT DISTINCT "scopeId" FROM ledger_expense_months'),
      ).toEqual([{ scopeId: a.id }]);
      for (const sql of [
        'UPDATE ledger_expense_months SET cash=0',
        'DELETE FROM ledger_expense_exclusions',
        'SELECT public.rebuild_expense_months()',
      ]) {
        await expect(db.query(sql)).rejects.toMatchObject({ code: '42501' });
      }
    });
    expect(await b.run(() => ledger.overview('2099-03'))).toMatchObject({
      paid: 90,
    });
    expect(await (await migrationDatabase()).query(audit)).toEqual([]);
  });

  it('跨月改期、冲抵、作废、恢复、软删与物理删除均按原单核对', async () => {
    const { a, db, owner, app } = pair;
    await a.run(async () => {
      const id = await db.transaction((m) => record(m, a.id, owner.userId, 60));
      const ledger = app.get(LedgerService);
      const read = () => ledger.overview('2099-04');
      await db.query(
        `UPDATE expenses SET "dueDate"='2099-04-02',"settlementOffsetAmount"=10 WHERE id=$1`,
        [id],
      );
      await db.query(
        `UPDATE expense_items SET "periodStart"='2099-04-01',"periodEnd"='2099-04-30',category='OTHER' WHERE "expenseId"=$1`,
        [id],
      );
      await db.query(
        `UPDATE disbursements SET "paidAt"='2099-04-01 00:00+08' WHERE "expenseId"=$1`,
        [id],
      );
      expect(await read()).toMatchObject({
        payable: 60,
        utilityDiff: 0,
        paid: 60,
        billProgress: { payable: 50, paid: 50 },
      });
      await db.query(`UPDATE expenses SET status='VOID' WHERE id=$1`, [id]);
      expect(await read()).toMatchObject({
        payable: 0,
        paid: 60,
        billProgress: { payable: 0, paid: 0 },
      });
      expect(await db.query(audit)).toEqual([]);
      await db.query(`UPDATE expenses SET status='PAID' WHERE id=$1`, [id]);
      await db.query(
        `UPDATE expense_items SET "deletedAt"=now() WHERE "expenseId"=$1`,
        [id],
      );
      expect(await read()).toMatchObject({
        payable: 0,
        paid: 60,
        billProgress: { payable: 50 },
      });
      await db.query(
        `UPDATE expense_items SET "deletedAt"=NULL WHERE "expenseId"=$1`,
        [id],
      );
      expect(await read()).toMatchObject({ payable: 60 });
      await db.query('DELETE FROM disbursements WHERE "expenseId"=$1', [id]);
      await db.query('DELETE FROM expenses WHERE id=$1', [id]);
      expect(
        await db.query(
          `SELECT * FROM ledger_expense_months WHERE month='2099-04-01'`,
        ),
      ).toEqual([]);
      expect(await db.query(audit)).toEqual([]);
    });
  });

  it('合同软删与原单作废重叠时只扣一次，恢复后使用并发更新的明细金额', async () => {
    const { a, app, db, owner } = pair;
    const master = await activateApartment(app, a.headers, a.id);
    await a.run(async () => {
      const id = await db.transaction(async (m) => {
        const first = await record(m, a.id, owner.userId, 15);
        const other = await record(m, a.id, owner.userId, 25);
        await m.query(
          `UPDATE expense_items SET "periodStart"='2099-05-01',"periodEnd"='2099-05-31'
           WHERE "expenseId" IN ($1,$2)`,
          [first, other],
        );
        await m.query(
          'UPDATE expenses SET "apartmentId"=NULL,"masterLeaseId"=$1 WHERE id=$2',
          [master, first],
        );
        return first;
      });
      const read = () => app.get(LedgerService).overview('2099-05');
      expect(await read()).toMatchObject({ payable: 40 });
      await db.query('UPDATE master_leases SET "deletedAt"=now() WHERE id=$1', [
        master,
      ]);
      expect(await read()).toMatchObject({ payable: 25 });
      await Promise.all([
        db.query("UPDATE expenses SET status='VOID' WHERE id=$1", [id]),
        db.query('UPDATE expense_items SET amount=17 WHERE "expenseId"=$1', [
          id,
        ]),
      ]);
      expect(await read()).toMatchObject({ payable: 25, utilityDiff: -25 });
      await db.query('UPDATE master_leases SET "deletedAt"=NULL WHERE id=$1', [
        master,
      ]);
      expect(await read()).toMatchObject({ payable: 25 });
      await db.query(
        `UPDATE expenses SET status='UNPAID',"totalAmount"=17 WHERE id=$1`,
        [id],
      );
      expect(await read()).toMatchObject({ payable: 42, utilityDiff: -42 });
      expect(await db.query(audit)).toEqual([]);
    });
  });

  it('历史回填、差异检测与重复重建不改原始记录', async () => {
    const { b, db, owner } = pair;
    const id = await b.run(() =>
      db.transaction((m) => record(m, b.id, owner.userId, 32.12)),
    );
    await b.run(() =>
      db.query("UPDATE expenses SET status='VOID' WHERE id=$1", [id]),
    );
    const admin = await migrationDatabase();
    const runner = admin.createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new MonthlyExpenseTotals1797638400028();
      const original = () =>
        runner.query('SELECT * FROM expenses WHERE id=$1', [id]);
      const before = await original();
      await migration.down(runner);
      await migration.up(runner);
      expect(await runner.query(audit)).toEqual([]);
      await runner.query(
        'UPDATE ledger_expense_months SET cash=cash+1 WHERE "scopeId"=$1',
        [b.id],
      );
      await runner.query(
        'DELETE FROM ledger_expense_exclusions WHERE "expenseId"=$1',
        [id],
      );
      expect((await runner.query(audit)).length).toBeGreaterThanOrEqual(2);
      for (let n = 0; n < 2; n++) {
        await runner.query('SELECT public.rebuild_expense_months()');
        expect(await runner.query(audit)).toEqual([]);
      }
      expect(await original()).toEqual(before);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });
});
