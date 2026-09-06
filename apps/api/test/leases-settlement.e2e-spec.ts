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
import { roundMoney } from '../src/common/utils/money.util';

dayjs.extend(utc);

const today = () => dayjs.utc().startOf('day');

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

  it('退租押金足额：应退押金与定损在结算账单轧差，净退 500', async () => {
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
        terminationReason: 'MUTUAL',
        terminateDate: today().format('YYYY-MM-DD'),
        damageDeduction: 500,
      })
      .expect(201);
    // -1000 应退押金 + 500 定损 = 净退 500；周期账单无未收
    expect(term.body.data.settlementNetAmount).toBe(-500);
    expect(term.body.data.depositReturnedAmount).toBe(1000);
    expect(term.body.data.outstandingAmount).toBe(0);

    const settlementBill = await http()
      .get(`/api/v1/staff/bills/${term.body.data.settlementBillId}`)
      .set(account.headers)
      .expect(200);
    expect(settlementBill.body.data.totalAmount).toBe(-500);
    expect(settlementBill.body.data.status).toBe('UNPAID');
    // 押金不再抵扣账单：无 DEPOSIT_DEDUCT 流水
    expect(
      settlementBill.body.data.payments.some(
        (p: any) => p.method === 'DEPOSIT_DEDUCT',
      ),
    ).toBe(false);
    // 登记退付后结清
    await http()
      .post(`/api/v1/staff/bills/${settlementBill.body.data.id}/refunds`)
      .set(account.headers)
      .send({ amount: 500, method: 'BANK_TRANSFER' })
      .expect(201);
  });

  it('退租后周期账单保留待收：未付租金与结算单正净额均可按正常流程收满', async () => {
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

    // 租金 2000 未付 + 定损 2000：结算账单 = -1000 押金 + 2000 定损 = 净补收 1000
    const term = await http()
      .post(`/api/v1/staff/leases/${leaseId}/terminate`)
      .set(account.headers)
      .send({
        terminationReason: 'MUTUAL',
        terminateDate: today().format('YYYY-MM-DD'),
        damageDeduction: 2000,
      })
      .expect(201);
    expect(term.body.data.settlementNetAmount).toBe(1000);
    expect(term.body.data.unpaidPeriodicAmount).toBe(2000);
    expect(term.body.data.outstandingAmount).toBe(3000);

    const after = await billsFor(leaseId);
    expect(after.filter((bill) => bill.status === 'WRITTEN_OFF')).toHaveLength(
      0,
    );
    const outstandingBills = after.filter(
      (bill) => bill.status === 'UNPAID' && bill.source !== 'DEPOSIT',
    );
    // 周期账单 2000 + 结算账单 1000 = 3000 待收
    expect(
      roundMoney(
        outstandingBills.reduce(
          (sum, bill) => sum + bill.totalAmount - bill.paidAmount,
          0,
        ),
      ),
    ).toBeCloseTo(term.body.data.outstandingAmount, 2);
    // 退租后按原额走正常收款流程全部收满
    for (const bill of outstandingBills) {
      await http()
        .post(`/api/v1/staff/bills/${bill.id}/payments`)
        .set(account.headers)
        .send({
          amount: roundMoney(bill.totalAmount - bill.paidAmount),
          method: 'CASH',
        })
        .expect(201);
    }
    const settled = await billsFor(leaseId);
    expect(
      settled.filter((b) => ['UNPAID', 'PENDING'].includes(b.status)),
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
