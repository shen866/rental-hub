import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, createUser } from './helpers';

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/login', () => {
    it('修改姓名保留联系电话和登录账号', async () => {
      const { account, headers, phone } = await createUser(app);
      await request(app.getHttpServer())
        .patch('/api/v1/staff/auth/profile')
        .set(headers)
        .send({ username: '新姓名', phone: '' })
        .expect(400);
      await request(app.getHttpServer())
        .patch('/api/v1/staff/auth/profile')
        .set(headers)
        .send({ username: '新姓名' })
        .expect(200);
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ account, password: 'e2e-pass-123456' })
        .expect(201);
      expect(res.body.data.user).toMatchObject({
        account,
        username: '新姓名',
        phone,
      });
      expect(res.body.data.accessToken).toEqual(expect.any(String));
    });

    it('密码错误返回 401', async () => {
      const { account, headers } = await createUser(app);
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ account, password: 'wrong-password' })
        .expect(401);
      expect(res.body.message).toContain('账号或密码错误');
      await request(app.getHttpServer())
        .get('/api/v1/staff/auth/profile')
        .set(headers)
        .expect(200);
    });

    it('联系手机号配合正确密码也不能登录', async () => {
      const { phone } = await createUser(app);
      await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ account: phone, password: 'e2e-pass-123456' })
        .expect(401);
    });
  });

  describe('GET /api/auth/profile', () => {
    it('携带令牌返回当前用户信息', async () => {
      const { token, phone, userId } = await createUser(app);
      const res = await request(app.getHttpServer())
        .get('/api/v1/staff/auth/profile')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(res.body.data.id).toBe(userId);
      expect(res.body.data.phone).toBe(phone);
      expect(res.body.data).not.toHaveProperty('role');
    });

    it('未携带令牌返回 401', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/staff/auth/profile')
        .expect(401);
    });
  });

  describe('PATCH /api/auth/password', () => {
    it('同一秒内改密并重新登录，新令牌立即可用，旧令牌不可用', async () => {
      const { account, headers } = await createUser(app);
      const http = request(app.getHttpServer());
      const path = '/api/v1/staff/auth';
      const password = 'next-pass-654321';
      jest.useFakeTimers({
        now: Math.floor(Date.now() / 1000) * 1000 + 500,
        doNotFake: [
          'nextTick',
          'hrtime',
          'performance',
          'queueMicrotask',
          'setImmediate',
          'clearImmediate',
          'setInterval',
          'clearInterval',
          'setTimeout',
          'clearTimeout',
        ],
      });
      try {
        await http
          .patch(path + '/password')
          .set(headers)
          .send({ oldPassword: 'e2e-pass-123456', newPassword: password })
          .expect(200);
        await http
          .post(path + '/login')
          .send({ account, password: 'e2e-pass-123456' })
          .expect(401);
        const login = await http
          .post(path + '/login')
          .send({ account, password })
          .expect(201);
        await http
          .get(path + '/profile')
          .set('Authorization', 'Bearer ' + login.body.data.accessToken)
          .expect(200);
        await http
          .get(path + '/profile')
          .set(headers)
          .expect(401);
      } finally {
        jest.useRealTimers();
      }
    });

    it('同一旧密码并发改密只有一次成功，原会话不能继续访问', async () => {
      const { headers, account } = await createUser(app);
      const http = request(app.getHttpServer());
      const change = (newPassword: string) =>
        http
          .patch('/api/v1/staff/auth/password')
          .set(headers)
          .send({ oldPassword: 'e2e-pass-123456', newPassword });
      const passwords = ['first-pass-123', 'second-pass-456'];
      const results = await Promise.all(passwords.map(change));
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      expect(results.find((r) => r.status !== 200)?.status).toBe(401);
      await http.get('/api/v1/staff/auth/profile').set(headers).expect(401);
      const winner = results.findIndex((r) => r.status === 200);
      // 单独启动登录实例，避免同一 IP 的限流额度受其他用例影响。
      const fresh = await createTestApp();
      try {
        const login = (password: string) =>
          request(fresh.getHttpServer())
            .post('/api/v1/staff/auth/login')
            .send({ account, password });
        await login(passwords[winner]).expect(201);
        await login(passwords[1 - winner]).expect(401);
        await login('e2e-pass-123456').expect(401);
      } finally {
        await fresh.close();
      }
    });

    it('原密码错误返回 401', async () => {
      const { token } = await createUser(app);
      await request(app.getHttpServer())
        .patch('/api/v1/staff/auth/password')
        .set('Authorization', `Bearer ${token}`)
        .send({
          oldPassword: 'not-the-password',
          newPassword: 'new-pass-654321',
        })
        .expect(401);
    });
  });
});

it('同一出口并发登录遵守五次上限，已登录账号仍能独立修改和读取个人信息', async () => {
  const app = await createTestApp();
  try {
    const client = request(app.getHttpServer());
    const users = await Promise.all(
      Array.from({ length: 24 }, () => createUser(app)),
    );
    const login = await Promise.all(
      users
        .slice(0, 6)
        .map(({ account }) =>
          client
            .post('/api/v1/staff/auth/login')
            .send({ account, password: 'e2e-pass-123456' }),
        ),
    );
    expect(login.map((r) => r.status).sort()).toEqual([
      201, 201, 201, 201, 201, 429,
    ]);
    expect(
      Number(login.find((r) => r.status === 429)?.headers['retry-after']),
    ).toBeGreaterThan(0);
    const path = '/api/v1/staff/auth/profile';
    for (const [i, result] of login.entries()) {
      if (result.status !== 201) continue;
      await client.get(path).set(users[i].headers).expect(401);
      users[i].headers.Authorization = 'Bearer ' + result.body.data.accessToken;
    }
    const writes = await Promise.all(
      users.map(({ headers }, i) =>
        client
          .patch(path)
          .set(headers)
          .send({ username: '并发成员' + i }),
      ),
    );
    expect(writes.map((r) => r.status)).toEqual(users.map(() => 200));
    const profiles = await Promise.all(
      users.map(({ headers }) => client.get(path).set(headers)),
    );
    profiles.forEach((res, i) => {
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: users[i].userId,
        account: users[i].account,
        username: '并发成员' + i,
      });
    });
  } finally {
    await app.close();
  }
});

it('并发密码登录仅保留一个会话，旧账号和公寓令牌均失效', async () => {
  const app = await createTestApp();
  try {
    const http = request(app.getHttpServer());
    const owner = await createUser(app, 'owner');
    const path = '/api/v1/staff/auth';
    const profile = (token: string) =>
      http.get(path + '/profile').auth(token, { type: 'bearer' });
    const login = () =>
      http
        .post(path + '/login')
        .send({ account: owner.account, password: 'e2e-pass-123456' })
        .expect(201);
    await http
      .get('/api/v1/staff/apartment-admin/rooms')
      .set(owner.headers)
      .expect(200);
    const sessions = await Promise.all([login(), login()]);
    const profiles = await Promise.all(
      sessions.map((res) => profile(res.body.data.accessToken)),
    );
    expect(profiles.map((r) => r.status).sort()).toEqual([200, 401]);
    await profile(owner.token).expect(401);
    const rejected = await http
      .get('/api/v1/staff/apartment-admin/rooms')
      .set(owner.headers)
      .expect(401);
    expect(rejected.body.code).toBe('ACCOUNT_SESSION_INVALID');
  } finally {
    await app.close();
  }
});

// 此用例需要再次登录，使用独立的限流窗口，避免占用改密用例的登录次数。
it('清空联系电话后仍能用原账号登录', async () => {
  const app = await createTestApp();
  try {
    const { account, headers } = await createUser(app);
    await request(app.getHttpServer())
      .patch('/api/v1/staff/auth/profile')
      .set(headers)
      .send({ username: '新姓名', phone: null })
      .expect(200);
    const login = await request(app.getHttpServer())
      .post('/api/v1/staff/auth/login')
      .send({ account, password: 'e2e-pass-123456' })
      .expect(201);
    expect(login.body.data.user).toMatchObject({ account, phone: null });
  } finally {
    await app.close();
  }
});
