import { INestApplication } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { createTestApp, createUserAndOrg, TestAccount } from './helpers';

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
