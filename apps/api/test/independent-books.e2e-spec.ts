import { createPaidLease } from './paid-lease.fixture';
import { randomUUID } from 'node:crypto';
import { SchedulerRegistry } from '@nestjs/schedule';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, createUser, enterFixture, nextPhone } from './helpers';
import { migrationDatabase } from './postgres.setup';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { MeterType } from '../src/modules/apartments/entities/meter.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { ExtraBillsService } from '../src/modules/bills/services/extra-bills.service';
import {
  Expense,
  ExpenseSource,
} from '../src/modules/expenses/entities/expense.entity';
import type { MonthlyJournalDto } from '../src/modules/ledger/dto/ledger-response.dto';

const base = '/api/v1/staff/';
const day = '2099-01-01';
const period = '2099-01';

async function prepareClock(app: import('@nestjs/common').INestApplication) {
  for (const job of app.get(SchedulerRegistry).getCronJobs().values())
    await job.stop();
  jest.useFakeTimers({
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
}

// 只推进业务时钟，保留 HTTP、数据库连接和 Jest 超时的真实计时器。
async function at(instant: string) {
  const now = new Date(instant + '+08:00');
  jest.setSystemTime(now);
  // 仅本套件的临时数据库，模拟押金交易的数据库默认时间，不重写历史行。
  await (
    await migrationDatabase()
  ).query(
    `ALTER TABLE deposit_transactions ALTER COLUMN "createdAt" SET DEFAULT '${now.toISOString()}'::timestamptz`,
  );
}

it('D2 独立对账：少收 400、补齐、次月退押 300，逐笔核对原单与现金导出', async () => {
  const app = await createTestApp();
  try {
    await prepareClock(app);
    await at(day + 'T12:00:00');
    const owner = await createUser(app, 'owner');
    const headers = owner.headers;
    const apartmentId = enterFixture(app, headers);
    const db = app.get(DataSource);
    const api = request(app.getHttpServer());
    const post = async (path: string, data: object) =>
      (
        await api
          .post(base + path)
          .set(headers)
          .send(data)
          .expect(201)
      ).body.data;
    const get = async (path: string, month = period) =>
      (
        await api
          .get(base + 'ledger/' + path)
          .set(headers)
          .query({ period: month })
          .expect(200)
      ).body.data;
    const flows = async (from: string, to: string) =>
      (
        await api
          .get(base + 'ledger/flows')
          .set(headers)
          .query({ from, to })
          .expect(200)
      ).body.data;
    const landlord = await post('landlords', {
      name: '验收房东',
      phone: nextPhone(),
    });
    const master = await post('master-leases', {
      apartmentId,
      landlordId: landlord.id,
      confirmTakeover: true,
      startDate: day,
      endDate: '2100-12-31',
      rentStartDate: day,
      rentCycle: 'MONTHLY',
      rentAmount: 1000,
      depositAmount: 0,
    });
    const [room] = await post('apartments/' + apartmentId + '/rooms/batch', {
      rooms: [{ roomNo: '101' }],
    });
    const { id } = await post('leases', {
      roomId: room.id,
      tenant: { name: '对账租客', phone: nextPhone() },
      startDate: day,
      endDate: '2099-12-31',
      rentCycle: 'MONTHLY',
      rentAmount: 1500,
      roomDepositAmount: 1500,
      waterUnitPrice: 2.5,
      powerUnitPrice: 1,
      initialWaterReading: 100,
      initialPowerReading: 0,
    });
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const rent = await db
      .getRepository(Bill)
      .findOneByOrFail({ leaseId: id, category: BillCategory.RENT });
    const path = 'leases/' + id;
    const deposit = path + '/charges/deposit';
    await post(deposit, {
      type: 'CHARGE',
      requestId: randomUUID(),
      method: 'CASH',
      amount: 1500,
      expectedBalance: 0,
      expectedDueAmount: 1500,
    });
    const collect = async (statementId: string, amount: number) => {
      const [row] = await post(path + '/payments', {
        statementIds: [statementId],
        amount,
        requestId: randomUUID(),
        method: 'CASH',
      });
      return row.id as string;
    };
    const first = await collect(rent.statementId!, 1100);
    // 起租当月没有上期周期账单。用两张独立水电凭证入账，真实分表跨期计算另由 MTR-01、MTR-03 验证。
    const fees = await db.transaction(async (manager) => {
      const extra = app.get(ExtraBillsService);
      const water = await extra.create(
        lease,
        {
          category: BillCategory.UTILITY,
          meterType: MeterType.WATER,
          name: '水费',
          amount: 50,
        },
        manager,
      );
      const power = await extra.create(
        lease,
        {
          category: BillCategory.UTILITY,
          meterType: MeterType.POWER,
          name: '电费',
          amount: 150,
        },
        manager,
      );
      return [water.bill, power.bill];
    });
    const water = await collect(fees[0].statementId!, 50);
    const power = await collect(fees[1].statementId!, 150);
    const payable = await db.getRepository(Expense).findOneByOrFail({
      masterLeaseId: master.id,
      source: ExpenseSource.CONTRACT,
    });
    expect(payable.totalAmount).toBe(1000);
    await post('expenses/' + payable.id + '/pay', {
      requestId: randomUUID(),
      amount: 1000,
      method: 'CASH',
    });
    const spend = (expenseType: string, amount: number) =>
      post('expenses/manual', {
        apartmentId,
        amount,
        expenseType,
        expenseCategory: expenseType,
        occurredDate: day,
        paid: true,
        method: 'CASH',
        requestId: randomUUID(),
      });
    const utilities = await spend('水电费用', 120);
    const repair = await spend('维修维护', 80);
    const monthEnd = '2099-01-31';
    const account = (month = period) => get('apartments/' + apartmentId, month);
    // 以下预期只来自上述合同和原始凭证，押金不计入经营毛利。
    const operating = {
      receivable: 1700,
      payable: 1200,
      grossProfit: 500,
      tenantDepositNet: 1500,
      paid: 1200,
    };
    expect(await account()).toMatchObject({
      ...operating,
      received: 1300,
      remaining: 400,
    });
    expect(await flows(day, monthEnd)).toMatchObject({
      income: 2800,
      expense: 1200,
      total: 7,
    });
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: rent.id }),
    ).toMatchObject({ paidAmount: 1100, status: 'PARTIAL' });
    const last = await collect(rent.statementId!, 400);
    expect(
      await db.getRepository(Bill).findOneByOrFail({ id: rent.id }),
    ).toMatchObject({ paidAmount: 1500, status: 'PAID' });
    const full = {
      ...operating,
      received: 1700,
      remaining: 0,
      billProgress: {
        receivable: 1700,
        received: 1700,
        payable: 1200,
        paid: 1200,
      },
    };
    expect(await account()).toMatchObject(full);
    const cash = await flows(day, monthEnd);
    expect(cash).toMatchObject({ income: 3200, expense: 1200, total: 8 });
    expect(
      cash.items
        .map((r: { amount: number }) => r.amount)
        .sort((a: number, b: number) => a - b),
    ).toEqual([-1000, -120, -80, 50, 150, 400, 1100, 1500]);
    const journal: MonthlyJournalDto = await get('journal');
    expect(journal.totals).toMatchObject(full);
    expect(await get('journal/export')).toEqual(journal);
    const byCategory = (name: string) =>
      journal.entries
        .filter((e) => e.category === name)
        .map((e) => [e.sourceId, e.amount])
        .sort();
    expect(byCategory('到期应收')).toEqual(
      [
        [rent.id, 1500],
        [fees[0].id, 50],
        [fees[1].id, 150],
      ].sort(),
    );
    expect(byCategory('经营实收')).toEqual(
      [
        [first, 1100],
        [water, 50],
        [power, 150],
        [last, 400],
      ].sort(),
    );
    const costs = [
      [payable.id, 1000],
      [utilities.id, 120],
      [repair.id, 80],
    ].sort();
    expect(byCategory('到期应付')).toEqual(costs);
    expect(byCategory('经营实付')).toEqual(costs);
    expect(byCategory('租客押金')).toEqual([[id, 1500]]);
    const csv = await api
      .get(base + 'ledger/cash/export')
      .set(headers)
      .query({ period })
      .expect(200);
    expect(
      csv.text
        .replace(/^\uFEFF/, '')
        .split(/\r?\n/)
        .sort(),
    ).toEqual(
      [
        '业务日期,收支方向,金额（元）',
        ...[1100, 50, 150, 400].map((n) => day + ',经营实收,' + n + '.00'),
        ...[1000, 120, 80].map((n) => day + ',经营实付,' + n + '.00'),
      ].sort(),
    );
    const feb = '2099-02';
    expect(await account(feb)).toMatchObject({
      expectedPayable: 1000,
      paid: 0,
    });
    await at('2099-02-01T00:00:00');
    const login = await post('auth/login', {
      account: owner.account,
      password: 'e2e-pass-123456',
    });
    const session = await api
      .post(base + 'auth/apartment-session')
      .auth(login.accessToken, { type: 'bearer' })
      .send({ apartmentId })
      .expect(201);
    headers.Authorization = 'Bearer ' + session.body.data.apartmentToken;
    await post(deposit, {
      type: 'REFUND',
      amount: 300,
      requestId: randomUUID(),
      method: 'CASH',
      expectedBalance: 1500,
      expectedDueAmount: 0,
    });
    expect(await account()).toMatchObject(full);
    expect(await flows(day, monthEnd)).toEqual(cash);
    expect(await flows('2099-02-01', '2099-02-28')).toMatchObject({
      income: 0,
      expense: 300,
      total: 1,
    });
    const next: MonthlyJournalDto = await get('journal', feb);
    expect(next.totals).toMatchObject({
      tenantDepositNet: 1200,
      received: 0,
      paid: 0,
    });
    expect(next.entries.filter((e) => e.category === '租客押金')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ day: '期初', amount: 1500 }),
        expect.objectContaining({
          day: '2099-02-01',
          amount: -300,
          sourceId: id,
        }),
      ]),
    );
  } finally {
    jest.useRealTimers();
    await app.close();
  }
});

it('上海月界 23:59 与次月 00:00 两笔租金各自归月，按原单核对跨月余额', async () => {
  const app = await createTestApp();
  try {
    await prepareClock(app);
    await at('2099-01-31T23:59:00');
    const { headers } = await createUser(app, 'owner');
    enterFixture(app, headers);
    const { id, req } = await createPaidLease(app, headers, {
      paymentAmount: 0,
      currentApartment: true,
      startDate: '2099-01-31',
    });
    const db = app.get(DataSource);
    const repo = db.getRepository(Bill);
    const rent = await repo.findOneByOrFail({
      leaseId: id,
      category: BillCategory.RENT,
    });
    const pay = async (amount: number) => {
      const result = await req
        .post(base + 'leases/' + id + '/payments')
        .set(headers)
        .send({
          statementIds: [rent.statementId],
          amount,
          method: 'CASH',
          requestId: randomUUID(),
        })
        .expect(201);
      return result.body.data[0].id as string;
    };
    const journal = async (month: string): Promise<MonthlyJournalDto> =>
      (
        await req
          .get(base + 'ledger/journal')
          .set(headers)
          .query({ period: month })
          .expect(200)
      ).body.data;
    const first = await pay(600);
    const january = await journal('2099-01');
    expect(january.totals).toMatchObject({ received: 600, remaining: 400 });
    const opening = await repo.findOneByOrFail({ id: rent.id });
    await at('2099-02-01T00:00:00');
    expect(await repo.findOneByOrFail({ id: rent.id })).toEqual(opening);
    const second = await pay(400);
    const receipts = (j: MonthlyJournalDto) =>
      j.entries.filter((e) => e.category === '经营实收');
    const closed = await journal('2099-01');
    expect(closed.totals).toMatchObject({ received: 600, remaining: 0 });
    expect(receipts(closed)).toMatchObject([
      { day: '2099-01-31', amount: 600, sourceId: first },
    ]);
    const feb = await journal('2099-02');
    expect(feb.totals.received).toBe(400);
    expect(receipts(feb)).toMatchObject([
      { day: '2099-02-01', amount: 400, sourceId: second },
    ]);
    expect(await repo.findOneByOrFail({ id: rent.id })).toMatchObject({
      paidAmount: 1000,
      status: 'PAID',
    });
  } finally {
    jest.useRealTimers();
    await app.close();
  }
});
