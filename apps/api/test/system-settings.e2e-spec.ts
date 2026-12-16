import { enterFixture } from './helpers';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, createUser } from './helpers';

describe('系统设置 (e2e)', () => {
  let app: INestApplication;
  let headers: Record<string, string>;
  const path = '/api/v1/staff/apartment-admin/settings';

  beforeAll(async () => {
    app = await createTestApp();
    headers = (await createUser(app, 'owner')).headers;
  });

  afterAll(async () => app.close());

  it('本公寓保存设置不影响另一公寓', async () => {
    enterFixture();
    const api = request(app.getHttpServer());
    await api
      .patch(path)
      .set(headers)
      .send({
        billingLeadDays: 2,
        meterReadingReminderDays: 0,
        skipWorkOrderAcceptance: true,
      })
      .expect(200);
    const other = await createUser(app, 'owner');
    expect(
      (await api.get(path).set(other.headers).expect(200)).body.data
        .skipWorkOrderAcceptance,
    ).toBe(false);
    const response = await api.get(path).set(headers).expect(200);
    expect(response.body.data).toMatchObject({
      meterReadingReminderDays: 0,
      skipWorkOrderAcceptance: true,
    });
  });

  it.each([
    { meterReadingReminderDays: null },
    { skipWorkOrderAcceptance: null },
    { meterReadingReminderDays: 31 },
  ])('拒绝无效配置 %j', async (patch) => {
    enterFixture();
    await request(app.getHttpServer())
      .patch(path)
      .set(headers)
      .send({
        billingLeadDays: 2,
        meterReadingReminderDays: 7,
        skipWorkOrderAcceptance: false,
        ...patch,
      })
      .expect(400);
  });
});
