import request from 'supertest';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { createTestApp, createUser, nextPhone } from './helpers';
import { spug } from '../src/modules/sms/gateway';

it('仅系统管理员能更换短信接口，停用后可测试但不能取得有效验证码', async () => {
  const app = await createTestApp();
  const db = app.get(DataSource);
  const http = request(app.getHttpServer());
  const path = '/api/v1/platform/sms';
  const secret = 'private_template';
  const send = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() => Promise.resolve(Response.json({ code: 200 })));
  try {
    app.get(ConfigService).set('app.smsTemplateCode', 'env_template');
    const admin = await createUser(app);
    const other = await createUser(app);
    await db.query('INSERT INTO system_admin ("userId") VALUES ($1)', [
      admin.userId,
    ]);
    await http.get(path).set(other.headers).expect(403);
    await http
      .put(path)
      .set(other.headers)
      .send({ ...spug, enabled: false })
      .expect(403);
    const initial = await http.get(path).set(admin.headers).expect(200);
    expect(initial.body.data).toMatchObject({
      fromEnvironment: true,
      enabled: true,
    });
    expect(initial.text).not.toContain('env_template');
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...spug, enabled: false, secret })
      .expect(200);
    const stored = await http.get(path).set(admin.headers).expect(200);
    expect(stored.text).not.toContain(secret);
    expect(
      JSON.stringify(await db.query('SELECT sms FROM platform_defaults')),
    ).not.toContain(secret);
    expect((await http.get('/api/v1/setup/status')).body.data.smsEnabled).toBe(
      false,
    );
    const phone = nextPhone();
    await http
      .post('/api/v1/staff/auth/register/code')
      .send({ phone })
      .expect(503);
    await http
      .post(path + '/test')
      .set(admin.headers)
      .send({ phone })
      .expect(201);
    expect((send.mock.calls[0][0] as URL).href).toContain(
      '/sms/' + secret + '?to=' + phone,
    );
    expect(await db.query('SELECT * FROM sms_challenges')).toEqual([]);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...spug, enabled: true })
      .expect(200);
    expect((await http.get('/api/v1/setup/status')).body.data.smsEnabled).toBe(
      true,
    );
    await http
      .post('/api/v1/staff/auth/register/code')
      .send({ phone })
      .expect(201);
    expect((send.mock.calls[1][0] as URL).href).toContain('/sms/' + secret);
    const custom = {
      ...spug,
      provider: 'custom',
      url: 'https://sms.example.com/send',
      method: 'JSON',
      header: 'Bearer',
      enabled: false,
    };
    await http.put(path).set(admin.headers).send(custom).expect(400);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...custom, secret: 'key123' })
      .expect(200);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...custom, url: 'https://other.example.com' })
      .expect(400);
    expect(await db.query('SELECT * FROM sms_challenges')).toEqual([]);
  } finally {
    send.mockRestore();
    await app.close();
  }
});
