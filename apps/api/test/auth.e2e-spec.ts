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
    it('修改姓名并清空手机号后仍可使用原账号登录', async () => {
      const { account, headers } = await createUser(app);
      await request(app.getHttpServer())
        .patch('/api/v1/staff/auth/profile')
        .set(headers)
        .send({ username: '新姓名', phone: '' })
        .expect(200);
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ account, password: 'e2e-pass-123456' })
        .expect(201);
      expect(res.body.data.user).toMatchObject({
        account,
        username: '新姓名',
        phone: null,
      });
      expect(res.body.data.accessToken).toEqual(expect.any(String));
    });

    it('密码错误返回 401', async () => {
      const { account } = await createUser(app);
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ account, password: 'wrong-password' })
        .expect(401);
      expect(res.body.message).toContain('账号或密码错误');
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
      expect(res.body.data).toHaveProperty('role');
    });

    it('未携带令牌返回 401', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/staff/auth/profile')
        .expect(401);
    });
  });

  describe('PATCH /api/auth/password', () => {
    it('改密后旧令牌失效、新密码可登录', async () => {
      const { token, account } = await createUser(app);
      const http = request(app.getHttpServer());

      await http
        .patch('/api/v1/staff/auth/password')
        .set('Authorization', `Bearer ${token}`)
        .send({
          oldPassword: 'e2e-pass-123456',
          newPassword: 'new-pass-654321',
        })
        .expect(200);

      await http
        .get('/api/v1/staff/auth/profile')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      await http
        .post('/api/v1/staff/auth/login')
        .send({ account, password: 'e2e-pass-123456' })
        .expect(401);
      const relogin = await http
        .post('/api/v1/staff/auth/login')
        .send({ account, password: 'new-pass-654321' })
        .expect(201);
      expect(relogin.body.data.accessToken).toEqual(expect.any(String));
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
