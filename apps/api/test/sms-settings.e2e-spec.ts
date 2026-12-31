import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import * as smsHttp from '../src/modules/sms/sms-http';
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
    .spyOn(smsHttp, 'sendRequest')
    .mockImplementation(() => Promise.resolve({ code: 200 }));
  try {
    app.get(ConfigService).set('app.smsTemplateCode', 'env_template');
    const admin = await createUser(app);
    const other = await createUser(app);
    await db.query('INSERT INTO system_admin ("userId") VALUES ($1)', [
      admin.userId,
    ]);
    const primary = {
      ...spug,
      channelId: 'initial',
      name: '主通道',
      revision: 0,
    };
    const select = (channelId: string, enabled: boolean, revision: number) =>
      http
        .put(path + '/current')
        .set(admin.headers)
        .send({ channelId, enabled, revision });
    await http.get(path).set(other.headers).expect(403);
    await http.put(path).set(other.headers).send(primary).expect(403);
    const reveal = path + '/credential';
    await http
      .post(reveal)
      .set(other.headers)
      .send({ channelId: 'initial', revision: 0 })
      .expect(403);
    const initial = await http.get(path).set(admin.headers).expect(200);
    expect(initial.body.data).toMatchObject({
      channels: [{ fromEnvironment: true }],
      enabled: true,
    });
    expect(initial.text).not.toContain('env_template');
    await select('initial', false, 0).expect(200);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...primary, revision: 1, secret })
      .expect(200);
    // 还原旧版单通道密文，验证按旧格式读取、首次写入升级和再次切回。
    const iv = randomBytes(12);
    const keyBytes = hkdfSync(
      'sha256',
      app.get(ConfigService).getOrThrow<string>('app.jwtSecret'),
      'rental-hub',
      'sms-v1',
      32,
    );
    const cipher = createCipheriv('aes-256-gcm', Buffer.from(keyBytes), iv);
    cipher.setAAD(Buffer.from(JSON.stringify(['spug', spug.url, spug.header])));
    const sealed = Buffer.concat([
      iv,
      cipher.update(secret),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString('base64');
    await db.query('UPDATE platform_defaults SET sms=$1', [
      { options: { ...spug, enabled: false, provider: 'spug' }, sealed },
    ]);
    const stored = await http.get(path).set(admin.headers).expect(200);
    expect(stored.text).not.toContain(secret);
    expect(stored.body.data.channels[0]).not.toHaveProperty('provider');
    expect(stored.body.data).not.toHaveProperty('preset');
    const shown = await http
      .post(reveal)
      .set(admin.headers)
      .send({ channelId: 'initial', revision: 0 })
      .expect(201);
    expect(shown.headers['cache-control']).toContain('no-store');
    expect(shown.body.data).toEqual({ credential: secret });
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
      .send({ phone, channelId: 'initial', revision: 0 })
      .expect(201);
    expect(send.mock.calls[0][0].url.href).toContain(
      '/sms/' + secret + '?to=' + phone,
    );
    expect(await db.query('SELECT * FROM sms_challenges')).toEqual([]);
    await select('initial', true, 0).expect(200);
    expect((await http.get('/api/v1/setup/status')).body.data.smsEnabled).toBe(
      true,
    );
    await http
      .post('/api/v1/staff/auth/register/code')
      .send({ phone })
      .expect(201);
    expect(send.mock.calls[1][0].url.href).toContain('/sms/' + secret);
    const custom = {
      ...spug,
      url: 'https://sms.example.com/send',
      method: 'JSON',
      header: 'Bearer',
      name: '备用',
      revision: 1,
    };
    await http.put(path).set(admin.headers).send(custom).expect(400);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...custom, secret: 'key123' })
      .expect(200);
    const list = (await http.get(path).set(admin.headers)).body.data;
    expect(
      JSON.stringify(await db.query('SELECT sms FROM platform_defaults')),
    ).not.toContain('"provider"');
    expect(list.currentId).toBe('initial');
    expect(list.channels).toHaveLength(2);
    expect(await db.query('SELECT * FROM sms_challenges')).toHaveLength(1);
    const channelId = list.channels[1].id;
    await select(channelId, false, 1).expect(409);
    await http
      .put(path + '/current')
      .set(other.headers)
      .send({ channelId, enabled: false, revision: 2 })
      .expect(403);
    await select(channelId, false, 2).expect(200);
    const denied = await http
      .post(reveal)
      .set(admin.headers)
      .send({ channelId, revision: 2 })
      .expect(409);
    expect(denied.text).not.toContain('key123');
    const key = await http
      .post(reveal)
      .set(admin.headers)
      .send({ channelId, revision: 3 })
      .expect(201);
    expect(key.body.data).toEqual({ credential: 'key123' });
    expect((await http.get(path).set(admin.headers)).text).not.toContain(
      'key123',
    );
    await http
      .put(path)
      .set(admin.headers)
      .send({
        ...custom,
        revision: 3,
        channelId,
        url: 'https://other.example.com',
      })
      .expect(400);
    expect(await db.query('SELECT * FROM sms_challenges')).toEqual([]);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...custom, name: '第二备用', revision: 3 })
      .expect(400);
    await http
      .put(path)
      .set(admin.headers)
      .send({ ...custom, name: '第二备用', revision: 3, secret: 'another-key' })
      .expect(200);
    await select('initial', true, 4).expect(200);
    const again = await http
      .post(reveal)
      .set(admin.headers)
      .send({ channelId: 'initial', revision: 5 })
      .expect(201);
    expect(again.body.data.credential).toBe(secret);
    const inactive = await http
      .post(reveal)
      .set(admin.headers)
      .send({ channelId, revision: 5 })
      .expect(201);
    expect(inactive.body.data.credential).toBe('key123');
  } finally {
    send.mockRestore();
    await app.close();
  }
});
