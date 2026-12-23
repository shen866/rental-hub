import {
  createApartment,
  createMember,
  createTestApp,
  enterFixture,
  nextPhone,
} from './helpers';
import { migrationDatabase } from './postgres.setup';
import { SchedulerRegistry } from '@nestjs/schedule';
import {
  Lease,
  LeaseStatus,
} from '../src/modules/leases/entities/lease.entity';
import { MeterType } from '../src/modules/apartments/entities/meter.entity';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource, IsNull, Not } from 'typeorm';
import { BillingAttempt } from '../src/shared/database/billing-attempt.entity';
import { DailyBillingJob } from '../src/daily-billing/daily-billing.job';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';

const startDate = '2099-01-01';
const endDate = '2099-12-31';
const occupied = 16;
const rent = 1000;
const deposit = 800;
const masterRent = 9000;
const masterDeposit = 5000;
const utilities = 5 * 4 + 25 * 0.8;
// 预期值只根据经营安排编制。补收旧欠款改变收款月的现金，原月毛利保持不变。
const januaryBooks = {
  period: '2099-01',
  income: 16 * rent,
  cost: masterRent + 120 + 80,
  received: 15 * rent,
  paid: masterRent + 120 + 80,
  tenantDepositNet: 15 * deposit,
};
const februaryBooks = {
  period: '2099-02',
  income: 16 * rent + utilities,
  cost: masterRent + 30,
  received: 16 * rent + utilities + rent - 400,
  paid: masterRent + 30,
  tenantDepositNet: 16 * deposit - deposit,
};
const marchBooks = {
  period: '2099-03',
  income: 14 * rent + 1100 + utilities,
  cost: masterRent,
  received: 14 * rent + 1100 + utilities + 400,
  paid: masterRent,
  tenantDepositNet: 15 * deposit,
};
const owner = { account: '13900000202', password: 'LeaseTest1234' };
const base = '/api/v1/staff/';

describe('20 间公寓连续三个账期经营验收', () => {
  let app: INestApplication;
  let db: DataSource;
  let http: ReturnType<typeof request>;
  let headers: Record<string, string>;
  let apartmentId: string;
  let masterLeaseId: string;
  const rooms: string[] = [];
  const leases: string[] = [];

  beforeAll(async () => {
    app = await createTestApp(false);
    db = app.get(DataSource);
    http = request(app.getHttpServer());
    // 避免宿主机跨整分钟时定时器与模拟日期并行出账。
    for (const job of app.get(SchedulerRegistry).getCronJobs().values())
      await job.stop();
    await app.get(DailyBillingJob).run();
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
  });
  afterAll(async () => {
    jest.useRealTimers();
    await app?.close();
  });

  const nextDay = new Date(startDate);
  /** 每个上海业务日执行一次生产日结。临时库的押金流水默认时间跟随模拟时钟，不改动已写入的账款。 */
  async function at(day: string, time = '12:00') {
    while (nextDay.toISOString().slice(0, 10) <= day) {
      const current = nextDay.toISOString().slice(0, 10);
      const now = new Date(
        current + 'T' + (current === day ? time : '00:05') + ':00+08:00',
      );
      jest.setSystemTime(now);
      await (
        await migrationDatabase()
      ).query(
        `ALTER TABLE deposit_transactions ALTER COLUMN "createdAt" SET DEFAULT '${now.toISOString()}'::timestamptz`,
      );
      await app.get(DailyBillingJob).run();
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    }
  }

  async function login(credentials: typeof owner) {
    const result = await http
      .post(base + 'auth/login')
      .send(credentials)
      .expect(201);
    const account = { Authorization: 'Bearer ' + result.body.data.accessToken };
    if (!apartmentId) return account;
    const entered = await http
      .post(base + 'auth/apartment-session')
      .set(account)
      .send({ apartmentId })
      .expect(201);
    return { Authorization: 'Bearer ' + entered.body.data.apartmentToken };
  }

  async function post(path: string, data: object = {}) {
    const response = await http
      .post(base + path)
      .set(headers)
      .send(data);
    if (response.status !== 201)
      throw new Error(path + ' ' + response.status + ' ' + response.text);
    return response.body.data;
  }

  /** 首次安装、分配合伙人权限，验证可查账且不能改物业。 */
  async function setup() {
    await http
      .post('/api/v1/setup')
      .send({
        ...owner,
        confirmPassword: owner.password,

        username: '所有者',
      })
      .expect(201);
    headers = await login(owner);
    const apartment = await createApartment(
      app,
      headers,
      '三月公寓',
      '模拟路1号',
    );
    headers = apartment.headers;
    apartmentId = apartment.id;
    enterFixture(app, headers);
    await db.query('UPDATE apartment_access SET "billingStart"=$1', [
      startDate,
    ]);
    const { headers: partner } = await createMember(app, headers, 'partner');
    await http
      .get(base + 'ledger/overview?period=2099-01')
      .set(partner)
      .expect(200);
    await http
      .patch(base + 'apartments/' + apartmentId)
      .set(partner)
      .send({ name: '越权' })
      .expect(403);
    const batch = await post('apartments/' + apartmentId + '/rooms/batch', {
      rooms: Array.from({ length: 20 }, (_, i) => ({
        roomNo: String(101 + i),
      })),
    });
    rooms.push(...batch.map((room: { id: string }) => room.id));
    expect(new Set(rooms).size).toBe(20);
    const landlord = await post('landlords', {
      name: '测试房东',
      phone: nextPhone(),
    });
    masterLeaseId = (
      await post('master-leases', {
        apartmentId,
        landlordId: landlord.id,
        confirmTakeover: true,
        startDate,
        endDate: '2100-12-31',
        rentStartDate: startDate,
        rentCycle: 'MONTHLY',
        rentAmount: masterRent,
        depositAmount: masterDeposit,
      })
    ).id;
  }

  function collect(id: string, amount: number) {
    return post('leases/' + id + '/payments', {
      requestId: randomUUID(),
      amount,
      method: 'CASH',
    });
  }

  /** 101 先付定金，116 的首期房租与押金留到次月补交。 */
  async function sign() {
    const phone = nextPhone();
    const booking = await post('bookings', {
      requestId: randomUUID(),
      contactName: '租客101',
      phone,
      roomId: rooms[0],
      checkInDate: startDate,
      depositAmount: 200,
      depositMethod: 'CASH',
    });
    for (let i = 0; i < occupied; i++) {
      const lease = await post('leases', {
        roomId: rooms[i],
        tenant: { name: '租客' + (101 + i), phone: i ? nextPhone() : phone },
        bookingId: i ? undefined : booking.id,
        startDate,
        endDate: i ? endDate : '2099-02-28',
        rentAmount: rent,
        rentCycle: 'MONTHLY',
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        roomDepositAmount: deposit,
        initialWaterReading: 0,
        initialPowerReading: 0,
        autoRenew: false,
      });
      leases.push(lease.id);
      if (i < occupied - 1)
        await collect(lease.id, rent + deposit - (i ? 0 : 200));
    }
  }

  function pay(id: string, amount: number) {
    return post('expenses/' + id + '/pay', {
      requestId: randomUUID(),
      amount,
      method: 'BANK_TRANSFER',
      paidAt: new Date().toISOString(),
    });
  }

  /** 只支付本期唯一一笔合同应付，重出或漏出均会失败。 */
  async function payContract(source: ExpenseSource, amount: number) {
    const bills = await db
      .getRepository(Expense)
      .findBy({ masterLeaseId, source, status: ExpenseStatus.UNPAID });
    expect(bills).toHaveLength(1);
    expect(bills[0].totalAmount).toBe(amount);
    await pay(bills[0].id, amount);
  }

  /** 验收产生的支出在付款前独立核对，避免重复计入手工支出。 */
  async function maintenance() {
    const order = await post('work-orders', {
      type: 'REPAIR',
      apartmentId,
      roomIds: [rooms[19]],
      description: '更换门锁',
      affectsRental: true,
      expectedCompletionAt: '2099-01-15T12:00:00Z',
    });
    await post('work-orders/' + order.id + '/complete', { cost: 120 });
    const accepted = await post('work-orders/' + order.id + '/accept');
    await pay(accepted.expenseId, 120);
    await post('expenses/manual', {
      apartmentId,
      expenseCategory: '保洁',
      amount: 80,
      occurredDate: '2099-01-10',
      method: 'CASH',
      paid: true,
    });
  }

  /** 月结对照只使用合同、读数和实际办理的收付，不从系统账单生成预期。 */
  async function reconcile(books: typeof januaryBooks, remaining = 0) {
    const { period, income, cost, received, paid, tenantDepositNet } = books;
    const result = await http
      .get(base + 'ledger/apartments/' + apartmentId)
      .query({ period })
      .set(headers)
      .expect(200);
    const expected = {
      period,
      receivable: income,
      payable: cost,
      grossProfit: income - cost,
      received,
      paid,
      remaining,
      billProgress: {
        receivable: income,
        received: income - remaining,
        payable: cost,
        paid: cost,
      },
      expectedReceivable: 0,
      expectedPayable: 0,
      depositNetPosition: tenantDepositNet - masterDeposit,
    };
    expect(result.body.data).toMatchObject({
      ...expected,
      tenantDepositNet,
      landlordDepositNet: masterDeposit,
    });
    const overview = await http
      .get(base + 'ledger/overview')
      .query({ period })
      .set(headers)
      .expect(200);
    expect(overview.body.data).toMatchObject({
      ...expected,
      apartmentCount: 1,
    });
  }

  /** 101 每月用水 5 吨、用电 25 度，其他房间读数不变。 */
  async function readMeters(ids: string[], cycle: number) {
    for (const leaseId of ids) {
      const pending = await db
        .getRepository(Bill)
        .findBy({ leaseId, status: BillStatus.PENDING });
      expect(pending.map((b) => b.meterType).sort()).toEqual([
        'POWER',
        'WATER',
      ]);
      for (const bill of pending) {
        const currentReading =
          leaseId === leases[0]
            ? cycle * (bill.meterType === MeterType.POWER ? 25 : 5)
            : 0;
        await post('bills/' + bill.id + '/utility-reading', { currentReading });
      }
    }
  }

  /** 二月部分收款、预付款退款、错误收款冲正并重新收款。 */
  async function february() {
    await at('2099-02-01', '00:30');
    headers = await login(owner);
    await collect(leases[15], rent + deposit);
    await reconcile(januaryBooks);
    await at('2099-02-02');
    await payContract(ExpenseSource.CONTRACT, masterRent);
    await readMeters(leases, 1);
    for (const [i, id] of leases.entries()) {
      if (i === 3) await collect(id, 600);
      else if (i === 4) {
        const [payment] = await collect(id, rent + 50);
        await post('payments/' + payment.id + '/refunds', {
          requestId: randomUUID(),
          amount: 50,
          method: 'CASH',
        });
      } else if (i === 5) {
        const [payment] = await collect(id, rent);
        await post('payments/' + payment.id + '/reverse', {
          note: '收款方式登记错误',
        });
        await collect(id, rent);
      } else await collect(id, rent + (i === 0 ? utilities : 0));
    }
    await post('expenses/manual', {
      apartmentId,
      expenseCategory: '水电',
      expenseType: '水电费用',
      amount: 30,
      occurredDate: '2099-02-02',
      method: 'CASH',
      paid: true,
    });
    await post('leases/' + leases[0] + '/renew', { endDate, rentAmount: 1100 });
    await post('leases/' + leases[1] + '/transfer-plan', {
      targetRoomId: rooms[16],
      handoverDate: '2099-03-01',
    });
    const checkout = 'leases/' + leases[2] + '/checkout-plan';
    await post(checkout, {
      terminateDate: '2099-02-28',
      terminationReason: 'MUTUAL',
    });
    await at('2099-02-28');
    expect(await post(checkout + '/bills')).toEqual([]);
    const settled = await post(checkout + '/settle', {
      finalWaterReading: 0,
      finalPowerReading: 0,
      refundMethod: 'CASH',
    });
    expect(settled.settlementNetAmount).toBe(-deposit);
    await reconcile(februaryBooks, 400);
  }

  /** 月初换房，原房当月不计租，新房承接押金；104 补交二月欠款。 */
  async function march() {
    await at('2099-03-01');
    headers = await login(owner);
    const transfer = await post('leases/' + leases[1] + '/transfer', {
      targetRoomId: rooms[16],
      handoverDate: '2099-03-01',
      newEndDate: endDate,
      finalWaterReading: 0,
      finalPowerReading: 0,
      initialWaterReading: 0,
      initialPowerReading: 0,
      expectedNetAmount: 0,
    });
    expect(transfer.checkout.settlementNetAmount).toBe(0);
    await payContract(ExpenseSource.CONTRACT, masterRent);
    const stayed = [leases[0], ...leases.slice(3)];
    await readMeters(stayed, 2);
    for (const id of stayed) {
      const amount =
        id === leases[0]
          ? 1100 + utilities
          : id === leases[3]
            ? rent + 400
            : rent;
      await collect(id, amount);
    }
    await collect(transfer.renewal.leaseId, rent);
    await at('2099-03-21');
    const inOperation = await http
      .get(base + 'ledger/apartments/' + apartmentId)
      .query({ period: '2099-03' })
      .set(headers)
      .expect(200);
    expect(inOperation.body.data).toMatchObject({
      totalRoomCount: 20,
      occupiedRoomCount: 15,
      effectiveLeaseCount: 15,
      occupancy: 0.75,
      rentCoverage: 1.68,
    });
    await reconcile(marchBooks);
    await at('2099-03-31');
    headers = await login(owner);
    await http
      .post(base + 'master-leases/' + masterLeaseId + '/exit')
      .set(headers)
      .send({
        previewToken: (
          await http
            .get(base + 'master-leases/' + masterLeaseId + '/exit/preview')
            .set(headers)
            .expect(200)
        ).body.data.token,
        exitedAt: new Date().toISOString(),
        income: 250,
        expense: 80,
      })
      .expect(204);
    expect(
      await db.getRepository(Lease).countBy({ status: LeaseStatus.ACTIVE }),
    ).toBe(0);
    await reconcile(januaryBooks);
    await reconcile(februaryBooks);
    // 退出结算单列现金，保留三个月的经营毛利及押金余额。
    await reconcile({
      ...marchBooks,
      received: marchBooks.received + 250,
      paid: marchBooks.paid + 80,
    });
  }

  it('从首次安装到经营退出，逐月核对实际收付、押金和毛利', async () => {
    await at(startDate);
    await setup();
    enterFixture(app, headers);
    await sign();
    await payContract(ExpenseSource.CONTRACT, masterRent);
    await payContract(ExpenseSource.DEPOSIT, masterDeposit);
    await at('2099-01-10');
    await maintenance();
    await at('2099-01-31', '08:00');
    await reconcile(januaryBooks, rent);
    await february();
    await march();
    expect(nextDay.toISOString().slice(0, 10)).toBe('2099-04-01');
    expect(
      await db.getRepository(BillingAttempt).findBy({ error: Not(IsNull()) }),
    ).toEqual([]);
  }, 120_000);
});
