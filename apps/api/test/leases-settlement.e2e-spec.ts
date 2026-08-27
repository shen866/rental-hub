import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import {
  createTestApp,
  createUserAndOrg,
  randomPhone,
  TestAccount,
} from './helpers';

dayjs.extend(utc);

const today = () => dayjs.utc().startOf('day');
const round2 = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

describe('租约退租与续租结算（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '退租续租测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  const setupRoomAndLease = async (roomNoBase: string, deposit: number) => { const roomNo = roomNoBase + '-' + Math.floor(Math.random() * 1e6);
    const aptRes = await http()
      .post('/api/apartments')
      .set(account.headers)
      .send({ name: `结算公寓-${roomNo}`, address: `结算路 ${roomNo}` })
      .expect(201);
    const apartmentId = aptRes.body.data.id as string;
    const roomRes = await http()
      .post(`/api/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo, layout: '一室一厅' }] })
      .expect(201);
    const roomId = roomRes.body.data[0].id as string;

    const tenantRes = await http()
      .post('/api/tenants')
      .set(account.headers)
      .send({ name: `租客-${roomNo}`, phone: randomPhone() })
      .expect(201);
    const tenantId = tenantRes.body.data.id as string;

    const startDate = today().format('YYYY-MM-DD');
    const endDate = today().add(1, 'year').format('YYYY-MM-DD');
    const leaseRes = await http()
      .post('/api/leases')
      .set(account.headers)
      .send({
        roomId,
        tenantId,
        startDate,
        endDate,
        rentCycle: 'MONTHLY',
        rentAmount: 2000,
        waterUnitPrice: 5,
        powerUnitPrice: 1,
        roomDepositAmount: deposit,
        keyDepositAmount: 0,
        initialWaterReading: 0,
        initialPowerReading: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    return {
      apartmentId,
      roomId,
      tenantId,
      leaseId: leaseRes.body.data.id as string,
    };
  };

  const billsFor = async (leaseId: string): Promise<any[]> => {
    const res = await http().get('/api/bills').set(account.headers).expect(200);
    return res.body.data.filter((bill: any) => bill.leaseId === leaseId);
  };

  it('退租押金足额：押金抵扣结清尾期账单并退还余款', async () => {
    const { leaseId } = await setupRoomAndLease('401', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    const rentBill = bills.find((b) => b.source === 'PERIODIC');
    await http()
      .post(`/api/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);
    await http()
      .post(`/api/bills/${rentBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 2000, method: 'CASH' })
      .expect(201);

    const term = await http()
      .post(`/api/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminateDate: today().format('YYYY-MM-DD'),
        damageDeduction: 500,
      })
      .expect(201);
    expect(term.body.data.outstandingAmount).toBe(0);
    expect(term.body.data.deductedAmount).toBeGreaterThan(0);
    expect(term.body.data.refundedAmount).toBeGreaterThan(0);

    const tailBill = await http()
      .get(`/api/bills/${term.body.data.tailBillId}`)
      .set(account.headers)
      .expect(200);
    expect(tailBill.body.data.status).toBe('PAID');
    expect(
      tailBill.body.data.payments.some(
        (p: any) => p.method === 'DEPOSIT_DEDUCT',
      ),
    ).toBe(true);

    const deposit = term.body.data.deposits.find((d: any) => d.type === 'ROOM');
    expect(round2(deposit.deductedAmount + deposit.refundedAmount)).toBeCloseTo(
      deposit.paidAmount,
      2,
    );
  });

  it('退租押金不足：未结账单改标尾账并可核销', async () => {
    const { leaseId } = await setupRoomAndLease('402', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    await http()
      .post(`/api/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);

    const term = await http()
      .post(`/api/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminateDate: today().format('YYYY-MM-DD'),
        damageDeduction: 2000,
      })
      .expect(201);
    expect(term.body.data.outstandingAmount).toBeGreaterThan(0);
    expect(term.body.data.settlementBillIds.length).toBeGreaterThan(0);

    const tailBillId = term.body.data.settlementBillIds[0] as string;
    const before = await http()
      .get(`/api/bills/${tailBillId}`)
      .set(account.headers)
      .expect(200);
    expect(before.body.data.source).toBe('SETTLEMENT');

    const remaining = round2(
      before.body.data.totalAmount - before.body.data.paidAmount,
    );
    await http()
      .post(`/api/bills/${tailBillId}/payments`)
      .set(account.headers)
      .send({ amount: remaining, method: 'CASH' })
      .expect(201);
    const after = await http()
      .get(`/api/bills/${tailBillId}`)
      .set(account.headers)
      .expect(200);
    expect(after.body.data.status).toBe('PAID');

    const secondTailId = term.body.data.settlementBillIds[1] as string;
    const writeOff = await http()
      .post(`/api/bills/${secondTailId}/write-off`)
      .set(account.headers)
      .send({ note: '确认收不回' })
      .expect(201);
    expect(writeOff.body.data.status).toBe('WRITTEN_OFF');
    expect(Number(writeOff.body.data.totalAmount)).toBeGreaterThan(0);
  });

  it('续租：旧租约 RENEWED、押金结转至新租约无现金流', async () => {
    const { leaseId } = await setupRoomAndLease('403', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    await http()
      .post(`/api/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);

    const renew = await http()
      .post(`/api/leases/${leaseId}/renew`)
      .set(account.headers)
      .send({ endDate: today().add(2, 'year').format('YYYY-MM-DD') })
      .expect(201);
    expect(renew.body.data.carried).toEqual([
      expect.objectContaining({ type: 'ROOM', amount: 1000 }),
    ]);

    const oldLease = await http()
      .get(`/api/leases/${leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(oldLease.body.data.status).toBe('RENEWED');

    const newLease = await http()
      .get(`/api/leases/${renew.body.data.leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(newLease.body.data.status).toBe('ACTIVE');
  });
});
