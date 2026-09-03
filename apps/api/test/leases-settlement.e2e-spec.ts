import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import {
  createTestApp,
  createUserAndOrg,
  deliverApartment,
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

  const setupRoomAndLease = async (roomNoBase: string, deposit: number) => {
    const roomNo = roomNoBase + '-' + Math.floor(Math.random() * 1e6);
    const aptRes = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: `结算公寓-${roomNo}`, address: `结算路 ${roomNo}` })
      .expect(201);
    const apartmentId = aptRes.body.data.id as string;
    const roomRes = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo, layout: '一室一厅' }] })
      .expect(201);
    const roomId = roomRes.body.data[0].id as string;
    // 公寓须先完成拿房交付（DELIVERED）才可签约
    await deliverApartment(app, account.headers, apartmentId);

    const tenantRes = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: `租客-${roomNo}`, phone: randomPhone() })
      .expect(201);
    const tenantId = tenantRes.body.data.id as string;

    const startDate = today().format('YYYY-MM-DD');
    const endDate = today().add(1, 'year').format('YYYY-MM-DD');
    const leaseRes = await http()
      .post('/api/v1/staff/leases')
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
    const res = await http()
      .get('/api/v1/staff/bills?pageSize=1000')
      .set(account.headers)
      .expect(200);
    return res.body.data.items.filter((bill: any) => bill.leaseId === leaseId);
  };

  it('退租押金足额：押金抵扣结清尾期账单并退还余款', async () => {
    const { leaseId } = await setupRoomAndLease('401', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    const rentBill = bills.find((b) => b.source === 'PERIODIC');
    await http()
      .post(`/api/v1/staff/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);
    await http()
      .post(`/api/v1/staff/bills/${rentBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 2000, method: 'CASH' })
      .expect(201);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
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
      .get(`/api/v1/staff/bills/${term.body.data.tailBillId}`)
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

  it('统一结算（缺省）：结算后未完成账单自动核销 WRITTEN_OFF 并备注退租统一结算', async () => {
    const { leaseId } = await setupRoomAndLease('402', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    await http()
      .post(`/api/v1/staff/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);

    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminateDate: today().format('YYYY-MM-DD'),
        damageDeduction: 2000,
      })
      .expect(201);
    expect(term.body.data.outstandingAmount).toBeGreaterThan(0);
    expect(term.body.data.unfinishedBillHandling).toBe('UNIFIED');
    expect(term.body.data.settlementBillIds.length).toBeGreaterThan(0);

    // 结算后该租约不再存在 UNPAID/PENDING 账单
    const after = await billsFor(leaseId);
    const unfinished = after.filter((b) =>
      ['UNPAID', 'PENDING'].includes(b.status),
    );
    expect(unfinished).toHaveLength(0);

    // 结算单快照中的尾账账单均被核销，备注「退租统一结算」
    const writtenOff = after.filter((b) => b.status === 'WRITTEN_OFF');
    expect(writtenOff.length).toBeGreaterThan(0);
    for (const bill of writtenOff) {
      expect(bill.note).toBe('退租统一结算');
      expect(Number(bill.totalAmount)).toBeGreaterThan(0);
    }
    // 倒欠金额只沉淀在结算单快照，与核销账单未收余额合计一致
    const writtenOffRemaining = round2(
      writtenOff.reduce(
        (sum: number, b: any) =>
          sum + Number(b.totalAmount) - Number(b.paidAmount),
        0,
      ),
    );
    expect(writtenOffRemaining).toBeCloseTo(
      Number(term.body.data.outstandingAmount),
      2,
    );
    // 押金抵扣发生并留痕（抵扣优先落在账期更早的历史租金账单）
    expect(term.body.data.deductTransactions.length).toBeGreaterThan(0);
  });

  it('逐个结算（INDIVIDUAL）：存在未完成账单时拒绝，先逐笔结清后成功且账单 PAID', async () => {
    const { leaseId } = await setupRoomAndLease('403', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    await http()
      .post(`/api/v1/staff/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);

    // 仍有未完成账单 → 400
    await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminateDate: today().format('YYYY-MM-DD'),
        unfinishedBillHandling: 'INDIVIDUAL',
      })
      .expect(400);

    // 对每笔未完成账单直接收款（账单走正常结算 → PAID）
    const open = (await billsFor(leaseId)).filter((b) =>
      ['UNPAID', 'PENDING'].includes(b.status),
    );
    for (const bill of open) {
      const remaining = round2(
        Number(bill.totalAmount) - Number(bill.paidAmount),
      );
      await http()
        .post(`/api/v1/staff/bills/${bill.id}/payments`)
        .set(account.headers)
        .send({ amount: remaining, method: 'CASH' })
        .expect(201);
    }

    // 全部结清后逐个结算成功，无账单被核销
    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminateDate: today().format('YYYY-MM-DD'),
        unfinishedBillHandling: 'INDIVIDUAL',
      })
      .expect(201);
    expect(term.body.data.unfinishedBillHandling).toBe('INDIVIDUAL');

    const after = await billsFor(leaseId);
    expect(after.filter((b) => b.status === 'WRITTEN_OFF')).toHaveLength(0);
    expect(
      after.filter((b) => ['UNPAID', 'PENDING'].includes(b.status)),
    ).toHaveLength(0);
  });

  it('续租：旧租约 RENEWED、押金结转至新租约无现金流', async () => {
    const { leaseId } = await setupRoomAndLease('403', 1000);
    const bills = await billsFor(leaseId);
    const depositBill = bills.find((b) =>
      b.items.every((i: any) => i.category === 'DEPOSIT'),
    );
    await http()
      .post(`/api/v1/staff/bills/${depositBill.id}/payments`)
      .set(account.headers)
      .send({ amount: 1000, method: 'BANK_TRANSFER' })
      .expect(201);

    const renew = await http()
      .post(`/api/v1/staff/leases/${leaseId}/renew`)
      .set(account.headers)
      .send({ endDate: today().add(2, 'year').format('YYYY-MM-DD') })
      .expect(201);
    expect(renew.body.data.carried).toEqual([
      expect.objectContaining({ type: 'ROOM', amount: 1000 }),
    ]);

    const oldLease = await http()
      .get(`/api/v1/staff/leases/${leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(oldLease.body.data.status).toBe('RENEWED');

    const newLease = await http()
      .get(`/api/v1/staff/leases/${renew.body.data.leaseId}`)
      .set(account.headers)
      .expect(200);
    expect(newLease.body.data.status).toBe('ACTIVE');
  });
});
