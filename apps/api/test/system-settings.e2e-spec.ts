import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, createUser } from './helpers';

describe('系统设置 (e2e)', () => {
  let app: INestApplication;
  let headers: Record<string, string>;
  const path = '/api/v1/staff/system-settings';

  beforeAll(async () => {
    app = await createTestApp();
    headers = (await createUser(app, 'owner')).headers;
  });

  afterAll(async () => app.close());

  it('并发修改不同字段后同时保留两项设置', async () => {
    const api = request(app.getHttpServer());
    await Promise.all([
      api
        .patch(path)
        .set(headers)
        .send({ meterReadingReminderDays: 0 })
        .expect(200),
      api
        .patch(path)
        .set(headers)
        .send({ skipWorkOrderAcceptance: true })
        .expect(200),
    ]);
    const response = await api.get(path).set(headers).expect(200);
    expect(response.body.data).toEqual({
      meterReadingReminderDays: 0,
      skipWorkOrderAcceptance: true,
    });
  });

  it.each([
    { meterReadingReminderDays: null },
    { skipWorkOrderAcceptance: null },
    { meterReadingReminderDays: 31 },
  ])('拒绝无效配置 %j', async (patch) => {
    await request(app.getHttpServer())
      .patch(path)
      .set(headers)
      .send(patch)
      .expect(400);
  });
});
