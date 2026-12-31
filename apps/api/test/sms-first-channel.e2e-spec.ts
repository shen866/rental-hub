import request from 'supertest';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { createTestApp, createUser } from './helpers';
import { spug } from '../src/modules/sms/gateway';

it('首条 HTTP 通道自动选中但不自动启用，重名和过期修改不覆盖原配置', async () => {
  const app = await createTestApp();
  try {
    app.get(ConfigService).set('app.smsTemplateCode', '');
    const admin = await createUser(app);
    await app
      .get(DataSource)
      .query('INSERT INTO system_admin ("userId") VALUES ($1)', [admin.userId]);
    const path = '/api/v1/platform/sms';
    const http = request(app.getHttpServer());
    const get = async () =>
      (await http.get(path).set(admin.headers).expect(200)).body.data;
    expect(await get()).toMatchObject({
      channels: [],
      enabled: false,
      currentId: '',
    });
    const dto = {
      ...spug,
      name: '首次配置',
      revision: 0,
      secret: 'test_first',
    };
    await http.put(path).set(admin.headers).send(dto).expect(200);
    const first = await get();
    expect(first.channels).toHaveLength(1);
    expect(first.currentId).toBe(first.channels[0].id);
    expect(first.enabled).toBe(false);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...dto, revision: 1 })
      .expect(400);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...dto, channelId: first.currentId, name: '过期修改' })
      .expect(409);
    expect(await get()).toEqual(first);
    const edit = {
      ...dto,
      channelId: first.currentId,
      revision: 1,
      secret: undefined,
    };
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...edit, url: 'https://other.example.com/{secret}' })
      .expect(400);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...edit, method: 'FORM', successValue: 'ok' })
      .expect(200);
    const updated = await get();
    expect(updated.channels[0]).toMatchObject({
      method: 'FORM',
      successValue: 'ok',
      hasSecret: true,
    });
    expect(updated.channels[0]).not.toHaveProperty('provider');
    expect(updated.currentId).toBe(first.currentId);
  } finally {
    await app.close();
  }
});
