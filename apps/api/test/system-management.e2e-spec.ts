import * as smsHttp from '../src/modules/sms/sms-http';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { createTestApp, createUser, nextPhone } from './helpers';

const auth = '/api/v1/staff/auth';
const platform = '/api/v1/platform';
const password = 'test-pass-123';

/** 通过真实账号、角色、建房接口验证并发和降额，短信仅在测试中捕获。 */
it('手机号注册、配额、并发建房、成员邀请和管理员交接', async () => {
  const app = await createTestApp(false);
  const db = app.get(DataSource);
  const http = request(app.getHttpServer());
  const sent = new Map<string, string>();
  const send = jest
    .spyOn(smsHttp, 'sendRequest')
    .mockImplementation((input) => {
      const params = input.url.searchParams;
      sent.set(params.get('to')!, params.get('code')!);
      return Promise.resolve({ code: 200 });
    });
  try {
    app.get(ConfigService).set('app.smsTemplateCode', 'test_template');
    const rootPhone = nextPhone();
    await http
      .post('/api/v1/setup')
      .send({
        account: rootPhone,
        password,
        confirmPassword: password,
        username: '管理员',
      })
      .expect(201);
    const login = async (account: string) => ({
      Authorization:
        'Bearer ' +
        (
          await http
            .post(auth + '/login')
            .send({ account, password })
            .expect(201)
        ).body.data.accessToken,
    });
    let root = await login(rootPhone);
    await http
      .post(auth + '/phone/new')
      .set(root)
      .send({ phone: rootPhone })
      .expect(201);
    await http
      .post(auth + '/phone/bind')
      .set(root)
      .send({ phone: rootPhone, code: sent.get(rootPhone), password })
      .expect(201);
    root = await login(rootPhone);
    /** 从模拟网关读取验证码并完成开户。 */
    async function register(phone: string) {
      await http
        .post(auth + '/register/code')
        .send({ phone })
        .expect(201);
      await http
        .post(auth + '/register')
        .send({ phone, password, username: '经营者', code: sent.get(phone) })
        .expect(201);
      return login(phone);
    }
    const phone = nextPhone();
    const owner = await register(phone);
    const user = (
      await http
        .get(auth + '/access')
        .set(owner)
        .expect(200)
    ).body.data;
    expect(user).toMatchObject({
      apartments: 0,
      members: 5,
      rooms: 50,
      grants: [],
    });
    const create = (requestId: string) =>
      http
        .post(auth + '/apartments')
        .set(owner)
        .send({ requestId, name: '并发公寓', address: '东路' });
    await create(randomUUID()).expect(409);
    const quota = (scope: string, id: string, members: number, rooms: number) =>
      http
        .put(platform + '/quotas')
        .set(root)
        .send({ scope, id, members, rooms, apartments: 1, reason: '试运行' });
    await quota('user', user.id, 2, 1).expect(200);
    const keys = [randomUUID(), randomUUID()];
    const results = await Promise.all(keys.map(create));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const i = results.findIndex((r) => r.status === 201);
    const { apartmentId } = results[i].body.data;
    await create(keys[i]).expect(201);
    const { apartmentToken } = (
      await http
        .post(auth + '/apartment-session')
        .set(owner)
        .send({ apartmentId })
        .expect(201)
    ).body.data;
    const business = { Authorization: 'Bearer ' + apartmentToken };
    const path = '/api/v1/staff/apartments/' + apartmentId + '/rooms';
    await http
      .post(path + '/batch')
      .set(business)
      .send({ rooms: [{ roomNo: '101' }, { roomNo: '102' }] })
      .expect(409);
    const room = (roomNo: string) =>
      http.post(path).set(business).send({ roomNo });
    expect(
      (await Promise.all([room('101'), room('102')]))
        .map((r) => r.status)
        .sort(),
    ).toEqual([201, 409]);
    const team = '/api/v1/staff/apartment-admin';
    const roleId = (
      await http
        .get(team + '/team')
        .set(business)
        .expect(200)
    ).body.data.roles[0].id;
    const invited = nextPhone();
    const invite = () =>
      http
        .post(team + '/invitations')
        .set(business)
        .send({ phone: invited, roleId });
    const { token } = (await invite().expect(201)).body.data;
    const guest = await register(invited);
    const [invitation] = (
      await http
        .get(auth + '/invitations')
        .set(guest)
        .expect(200)
    ).body.data;
    const accept = () =>
      http
        .post(auth + '/invitations/accept')
        .set(guest)
        .send({ invitationId: invitation.id, token });
    await quota('apartment', apartmentId, 1, 0).expect(200);
    await invite().expect(409);
    await accept().expect(409);
    await room('103').expect(409);
    await quota('apartment', apartmentId, 2, 1).expect(200);
    await accept().expect(201);
    const [apt] = (
      await http
        .get(platform + '/apartments')
        .set(root)
        .expect(200)
    ).body.data;
    expect(apt).toMatchObject({ memberCount: 2, roomCount: 1 });
    const replacement = nextPhone();
    await http
      .post(auth + '/phone/new')
      .set(guest)
      .send({ phone: replacement })
      .expect(201);
    await http
      .post(auth + '/phone/appeal')
      .set(guest)
      .send({ phone: replacement, password, code: sent.get(replacement) })
      .expect(201);
    await http
      .get(platform + '/appeals')
      .set(guest)
      .expect(403);
    const [appeal] = (
      await http
        .get(platform + '/appeals')
        .set(root)
        .expect(200)
    ).body.data;
    const review = () =>
      http
        .put(platform + '/appeals/' + appeal.id)
        .set(root)
        .send({ enabled: true });
    await review().expect(200);
    await review().expect(409);
    const audit = await http
      .get(platform + '/audits')
      .set(root)
      .expect(200);
    expect(audit.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: 'phone.review', reason: '' }),
        expect.objectContaining({ action: 'quota.user', reason: '试运行' }),
      ]),
    );
    await http
      .get(auth + '/profile')
      .set(guest)
      .expect(401);
    const changed = await login(replacement);
    await http
      .get(auth + '/apartments')
      .set(changed)
      .expect(200)
      .expect((res) => expect(res.body.data).toHaveLength(1));
    const give = (pass: string) =>
      http
        .put(platform + '/users/' + user.id + '/handover')
        .set(root)
        .send({ password: pass });
    await give('wrong').expect(403);
    await give(password).expect(200);
    await http
      .get(platform + '/users')
      .set(root)
      .expect(401);
    await http
      .get(platform + '/users')
      .set(owner)
      .expect(401);
    const [admin] = await db.query<{ userId: string }[]>(
      'SELECT * FROM system_admin',
    );
    expect(admin.userId).toBe(user.id);
  } finally {
    send.mockRestore();
    await app.close();
  }
});

/** 旧账号首次绑定，验证码不能跨用途复用，换号时验证两个号码。 */
it('绑定、验证码登录、找回密码与换号保持同一用户', async () => {
  const app = await createTestApp();
  const http = request(app.getHttpServer());
  const db = app.get(DataSource);
  const send = jest
    .spyOn(smsHttp, 'sendRequest')
    .mockImplementation(() => Promise.resolve({ code: 200 }));
  const code = () => {
    const input = send.mock.calls.at(-1)![0];
    return input.url.searchParams.get('code');
  };
  const cool = () =>
    db.query(
      'UPDATE sms_challenges SET "sentAt"=now()-interval \'61 seconds\'',
    );
  try {
    app.get(ConfigService).set('app.smsTemplateCode', 'test_template');
    const legacy = await createUser(app);
    const phone = nextPhone();
    await http
      .post(auth + '/phone/new')
      .set(legacy.headers)
      .send({ phone })
      .expect(201);
    await http
      .post(auth + '/phone/bind')
      .set(legacy.headers)
      .send({ phone, code: code(), password: 'e2e-pass-123456' })
      .expect(201);
    await cool();
    await http
      .post(auth + '/access/code')
      .send({ phone, purpose: 'login' })
      .expect(201);
    await http
      .post(auth + '/recover')
      .send({ phone, code: code(), newPassword: password })
      .expect(400);
    const previous = await http
      .post(auth + '/login')
      .send({ account: phone, password: 'e2e-pass-123456' })
      .expect(201);
    const session = await http
      .post(auth + '/login/sms')
      .send({ phone, code: code() })
      .expect(201);
    expect(session.body.data.user.id).toBe(legacy.userId);
    await http
      .get(auth + '/profile')
      .auth(previous.body.data.accessToken, { type: 'bearer' })
      .expect(401);
    await http
      .get(auth + '/profile')
      .auth(session.body.data.accessToken, { type: 'bearer' })
      .expect(200);
    await http
      .post(auth + '/login/sms')
      .send({ phone, code: code() })
      .expect(400);
    await cool();
    await http
      .post(auth + '/access/code')
      .send({ phone, purpose: 'recover' })
      .expect(201);
    await http
      .post(auth + '/recover')
      .send({ phone, code: code(), newPassword: password })
      .expect(201);
    await http
      .get(auth + '/profile')
      .auth(session.body.data.accessToken, { type: 'bearer' })
      .expect(401);
    const headers = {
      Authorization:
        'Bearer ' +
        (
          await http
            .post(auth + '/login')
            .send({ account: phone, password })
            .expect(201)
        ).body.data.accessToken,
    };
    await cool();
    await http
      .post(auth + '/phone/old')
      .set(headers)
      .expect(201);
    const oldCode = code();
    const next = nextPhone();
    await http
      .post(auth + '/phone/new')
      .set(headers)
      .send({ phone: next })
      .expect(201);
    await http
      .post(auth + '/phone/bind')
      .set(headers)
      .send({ phone: next, password, code: code() })
      .expect(400);
    await http
      .post(auth + '/phone/bind')
      .set(headers)
      .send({
        phone: next,
        password,
        oldCode,
        code: code() === '000000' ? '111111' : '000000',
      })
      .expect(400);
    await http
      .post(auth + '/phone/bind')
      .set(headers)
      .send({ phone: next, password, code: code(), oldCode })
      .expect(201);
    await http
      .post(auth + '/login')
      .send({ account: phone, password })
      .expect(401);
    const result = await http
      .post(auth + '/login')
      .send({ account: next, password })
      .expect(201);
    expect(result.body.data.user.id).toBe(legacy.userId);
  } finally {
    send.mockRestore();
    await app.close();
  }
});
