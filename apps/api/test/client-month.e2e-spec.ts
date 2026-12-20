import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { createApartmentPair } from './apartment-pair.fixture';
import { createPaidLease } from './paid-lease.fixture';
import { createMember, createUser, createApartment } from './helpers';
import type { MonthlyJournalDto } from '../src/modules/ledger/dto/ledger-response.dto';

const base = '/api/v1/staff/';
const today = businessToday();
const run = process.env.E2E_CLIENT_MONTH === '1' ? it : it.skip;
run(
  '双公寓月结、原单、部分失败和权限隔离',
  async () => {
    const { a, b, app, owner, db } = await createApartmentPair();
    try {
      const api = request(app.getHttpServer());
      await a.run(() =>
        createPaidLease(app, a.headers, {
          currentApartment: true,
          startDate: startOfDay(today)
            .subtract(1, 'month')
            .format('YYYY-MM-DD'),
          paymentAmount: 0,
          landlordDeposit: 600,
        }),
      );
      await b.run(() =>
        createPaidLease(app, b.headers, {
          currentApartment: true,
          startDate: today,
        }),
      );
      const journal = (headers: Record<string, string>, suffix = '') =>
        api
          .get(base + 'ledger/journal' + suffix)
          .set(headers)
          .query({ period: today.slice(0, 7) });
      for (let i = 1; i <= 21; i++)
        await api
          .post(base + 'expenses/manual')
          .set(b.headers)
          .send({
            apartmentId: b.id,
            amount: i,
            expenseCategory: '清洁' + i,
            expenseType: '其他支出',
            occurredDate: today,
            dueDate: today,
            paid: false,
            requestId: randomUUID(),
          })
          .expect(201);
      const before: MonthlyJournalDto = (await journal(b.headers).expect(200))
        .body.data;
      expect(before.totals.billProgress?.payable).toBe(3231);
      expect(before.totals.received).toBe(1000);
      expect(before.totals.tenantDepositNet).toBe(1000);
      const reader = await createMember(app, b.headers, ['ledger:view']);
      const hidden: MonthlyJournalDto = (
        await journal(reader.headers).expect(200)
      ).body.data;
      expect(hidden.entries.length).toBeGreaterThan(0);
      expect(hidden.entries.some((e) => e.sourceId || e.transactionId)).toBe(
        false,
      );
      await journal(reader.headers, '/export').expect(403);
      await journal({
        ...reader.headers,
        'x-target-apartment-id': a.id,
      }).expect(403);
      const denied = await createMember(app, a.headers, [
        'room:view',
        'data:export',
      ]);
      await journal(denied.headers, '/export').expect(403);
      const creator = await createUser(app, 'creator');
      const c = await createApartment(app, creator.headers, '无台账权限');
      for (const [apt, userId, permission] of [
        [b.id, denied.userId, 'ledger:view'],
        [c.id, owner.userId, 'room:view'],
      ])
        await db.query(
          `WITH m AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id),
 r AS (INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$3,$3,ARRAY[$4]::text[],false) RETURNING id)
 INSERT INTO apartment_member_roles SELECT $1,m.id,r.id,true FROM m,r`,
          [apt, userId, randomUUID(), permission],
        );

      await journal(denied.headers).expect(403);
      await api
        .post(base + 'auth/apartment-groups')
        .auth(owner.token, { type: 'bearer' })
        .send({ name: '月结组合', apartmentIds: [a.id, b.id, c.id] })
        .expect(201);
      await promisify(execFile)(process.execPath, ['test/month-live.mjs'], {
        cwd: '../client',
        timeout: 95000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          CHROMIUM_PATH: process.env.CHROMIUM_PATH,
          TEST_APP_ORIGIN: await app.getUrl(),
          PERIOD: today.slice(0, 7),
          ACCOUNT: owner.account,
          LIMITED: denied.account,
          APT: a.id,
          OTHER: b.id,
          EXCLUDED: c.id,
        },
      });
      const after: MonthlyJournalDto = (
        await journal(a.headers, '/export').expect(200)
      ).body.data;
      expect(after.totals.billProgress?.receivable).toBe(1056);
      expect(after.totals.billProgress?.payable).toBe(3088);
      expect(after.totals.landlordDepositNet).toBe(600);
      expect(
        after.entries.filter((e) => e.category === '房东押金'),
      ).toMatchObject([{ amount: 600, sourceType: 'master' }]);
      expect(after.totals.received).toBe(90);
      expect(
        after.entries
          .filter((e) => e.category === '经营实收')
          .map((e) => e.amount)
          .sort(),
      ).toEqual([-10, -100, 100, 100]);
      expect(after.totals.paid).toBe(3088);
      expect(
        after.entries
          .filter((e) => e.category === '经营实付')
          .map((e) => e.amount)
          .sort(),
      ).toEqual([-88, 3000, 88, 88]);
      expect((await journal(b.headers).expect(200)).body.data).toEqual(before);
    } finally {
      await app.close();
    }
  },
  120000,
);
