import * as smsHttp from '../src/modules/sms/sms-http';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SmsAuthService } from '../src/modules/auth/sms-auth.service';
import { createTestApp, createUser, nextPhone } from './helpers';

const path = '/api/v1/staff/auth';
const password = 'test-pass-123';
const newPassword = 'next-pass-234';

describe('短信注册和修改密码', () => {
  let app: INestApplication;
  const sent: URL[] = [];
  const send = jest
    .spyOn(smsHttp, 'sendRequest')
    .mockImplementation((input) => {
      sent.push(input.url);
      return Promise.resolve({
        code: 200,
        msg: '请求成功',
        request_id: 'mock',
      });
    });

  beforeAll(async () => {
    app = await createTestApp();
    app.get(ConfigService).set('app.smsTemplateCode', 'test_template');
  });
  afterAll(async () => {
    send.mockRestore();
    await app?.close();
  });

  it('并发注册只成功一次，修改联系号码不改变验证码收件人，改密撤销旧会话', async () => {
    const http = request(app.getHttpServer());
    const phone = nextPhone();
    const result = await http
      .post(path + '/register/code')
      .send({ phone })
      .expect(201);
    expect(result.body.data).toEqual({ success: true });
    const url = sent[0];
    const code = url.searchParams.get('code');
    expect(url.origin + url.pathname).toBe(
      'https://push.spug.cc/sms/test_template',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      to: phone,
      code: expect.stringMatching(/^\d{6}$/),
      number: '10',
    });
    await http
      .post(path + '/register/code')
      .send({ phone })
      .expect(429);
    expect(send).toHaveBeenCalledTimes(1);
    const register = () =>
      http
        .post(path + '/register')
        .send({ phone, code, password, username: '新用户' });
    const responses = await Promise.all([register(), register()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);

    const login = await http
      .post(path + '/login')
      .send({ account: phone, password })
      .expect(201);
    const headers = { Authorization: 'Bearer ' + login.body.data.accessToken };
    await http
      .patch(path + '/password')
      .set(headers)
      .send({ oldPassword: password, newPassword })
      .expect(403);
    await http
      .patch(path + '/profile')
      .set(headers)
      .send({ username: '新用户', phone: nextPhone() })
      .expect(200);
    await http
      .patch(path + '/password/sms')
      .set(headers)
      .send({ newPassword, code })
      .expect(400);
    await app
      .get(DataSource)
      .query(`UPDATE sms_challenges SET "sentAt"=now()-interval '61 seconds'`);
    await http
      .post(path + '/password/code')
      .set(headers)
      .send({ phone: nextPhone() })
      .expect(201);
    const reset = sent[1].searchParams;
    expect(reset.get('to')).toBe(phone);
    await http
      .patch(path + '/password/sms')
      .set(headers)
      .send({ newPassword, code: reset.get('code') })
      .expect(200);
    await http
      .get(path + '/profile')
      .set(headers)
      .expect(401);
    await http
      .post(path + '/login')
      .send({ account: phone, password: newPassword })
      .expect(201);
  });

  it('不能给未验证的联系号码发送改密短信', async () => {
    const { headers } = await createUser(app);
    const http = request(app.getHttpServer());
    const before = sent.length;
    await http.post(path + '/password/code').expect(401);
    expect(sent).toHaveLength(before);
    await http
      .post(path + '/password/code')
      .set(headers)
      .expect(403);
    expect(sent).toHaveLength(before);
  });

  it('五次错误后正确码也不能使用，过期码不可用', async () => {
    const sms = app.get(SmsAuthService);
    const phone = nextPhone();
    await sms.sendRegistrationCode(phone);
    const code = sent.at(-1)!.searchParams.get('code')!;
    const dto = { phone, username: '测试', password, code };
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++)
      await expect(sms.register({ ...dto, code: wrong })).rejects.toThrow(
        '验证码错误',
      );
    await expect(sms.register(dto)).rejects.toThrow('验证码错误');
    const other = nextPhone();
    await sms.sendRegistrationCode(other);
    await app
      .get(DataSource)
      .query(`UPDATE sms_challenges SET "expiresAt"=now()-interval '1 second'`);
    await expect(
      sms.register({
        ...dto,
        phone: other,
        code: sent.at(-1)!.searchParams.get('code')!,
      }),
    ).rejects.toThrow('验证码错误');
  });

  it('供应商拒绝时不启用验证码，不回显供应商信息', async () => {
    send.mockImplementationOnce(() =>
      Promise.resolve({ code: 500, msg: 'private error' }),
    );
    const result = await request(app.getHttpServer())
      .post(path + '/register/code')
      .send({ phone: nextPhone() })
      .expect(503);
    expect(result.text).not.toContain('private error');
    expect(
      await app
        .get(DataSource)
        .query('SELECT 1 FROM sms_challenges WHERE digest IS NOT NULL'),
    ).toEqual([]);
  });
});
