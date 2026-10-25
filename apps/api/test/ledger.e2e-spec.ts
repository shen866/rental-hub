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

describe('经营概览对账（e2e）', () => {
  let app: INestApplication;
  let account: TestAccount;

  beforeAll(async () => {
    app = await createTestApp();
    account = await createUserAndOrg(app, '经营概览测试');
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());

  it('单公寓账期对账返回毛利/水电差价/空置成本等口径', async () => {
    const aptRes = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: '对账公寓-' + Date.now(), address: '对账路 1 号' })
      .expect(201);
    const apartmentId = aptRes.body.data.id as string;

    const ledger = await http()
      .get(`/api/v1/staff/ledger/apartments/${apartmentId}`)
      .query({ period: today().format('YYYY-MM') })
      .set(account.headers)
      .expect(200);
    expect(ledger.body.data).toHaveProperty('receivable');
    expect(ledger.body.data).toHaveProperty('payable');
    expect(ledger.body.data).toHaveProperty('grossProfit');
    expect(ledger.body.data).toHaveProperty('utilityDiff');
    expect(ledger.body.data).toHaveProperty('vacancyCost');
    expect(ledger.body.data).toHaveProperty('depositNetPosition');
  });

  it('历史月保留核销应收并单列损失，房态不取当前值', async () => {
    const apartment = await http()
      .post('/api/v1/staff/apartments')
      .set(account.headers)
      .send({ name: '历史对账公寓-' + Date.now(), address: '对账路 2 号' })
      .expect(201);
    const apartmentId = apartment.body.data.id as string;
    await deliverApartment(app, account.headers, apartmentId);
    const rooms = await http()
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(account.headers)
      .send({ rooms: [{ roomNo: '101', layout: '一室一厅' }] })
      .expect(201);
    const tenant = await http()
      .post('/api/v1/staff/tenants')
      .set(account.headers)
      .send({ name: '历史租客', phone: randomPhone() })
      .expect(201);
    const start = today().subtract(2, 'month').startOf('month');
    const lease = await http()
      .post('/api/v1/staff/leases')
      .set(account.headers)
      .send({
        roomId: rooms.body.data[0].id,
        tenantId: tenant.body.data.id,
        startDate: start.format('YYYY-MM-DD'),
        endDate: start.add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 2400,
        waterUnitPrice: 4,
        powerUnitPrice: 0.8,
        roomDepositAmount: 1000,
        keyDepositAmount: 0,
        status: 'ACTIVE',
      })
      .expect(201);
    const bills = await http()
      .get('/api/v1/staff/bills')
      .query({ leaseId: lease.body.data.id, pageSize: 100 })
      .set(account.headers)
      .expect(200);
    const firstBill = bills.body.data.items.find((bill: any) =>
      dayjs.utc(bill.billingDate).isSame(start, 'day'),
    );
    await http()
      .post(`/api/v1/staff/bills/${firstBill.id}/write-off`)
      .set(account.headers)
      .send({ note: '历史坏账' })
      .expect(201);

    const ledger = await http()
      .get(`/api/v1/staff/ledger/apartments/${apartmentId}`)
      .query({ period: start.format('YYYY-MM') })
      .set(account.headers)
      .expect(200);
    expect(ledger.body.data).toMatchObject({
      receivable: 2400,
      writeOffLoss: 2400,
      grossProfit: 0,
      occupancy: null,
      vacancyCost: null,
      occupiedRoomCount: 1,
    });
  });

  it('组织级概览聚合所有公寓', async () => {
    const overview = await http()
      .get('/api/v1/staff/ledger/overview')
      .query({ period: today().format('YYYY-MM') })
      .set(account.headers)
      .expect(200);
    expect(overview.body.data).toHaveProperty('apartmentCount');
    expect(overview.body.data).toHaveProperty('grossProfit');
    expect(Array.isArray(overview.body.data.rows)).toBe(true);
  });
});
