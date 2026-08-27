import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, createUser, randomPhone } from './helpers';

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/register', () => {
    it('注册成功返回 accessToken 与用户信息', async () => {
      const phone = randomPhone();
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/register')
        .send({ phone, username: '张三', password: 'secret123' })
        .expect(201);

      expect(res.body.data.accessToken).toEqual(expect.any(String));
      expect(res.body.data.user.phone).toBe(phone);
      expect(res.body.data.user.username).toBe('张三');
      expect(res.body.data.user.passwordHash).toBeUndefined();
    });

    it('重复手机号注册返回 409', async () => {
      const phone = randomPhone();
      const http = request(app.getHttpServer());
      await http
        .post('/api/v1/staff/auth/register')
        .send({ phone, username: '张三', password: 'secret123' })
        .expect(201);

      const res = await http
        .post('/api/v1/staff/auth/register')
        .send({ phone, username: '李四', password: 'secret123' })
        .expect(409);
      expect(res.body.statusCode).toBe(409);
      expect(res.body.message).toContain('已注册');
    });

    it('非法手机号 / 过短密码返回 400', async () => {
      const http = request(app.getHttpServer());
      await http
        .post('/api/v1/staff/auth/register')
        .send({ phone: '123', username: '张三', password: 'secret123' })
        .expect(400);
      await http
        .post('/api/v1/staff/auth/register')
        .send({ phone: randomPhone(), username: '张三', password: '123' })
        .expect(400);
    });
  });

  describe('POST /api/auth/login', () => {
    it('登录成功返回令牌', async () => {
      const { phone } = await createUser(app);
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ phone, password: 'e2e-pass-123456' })
        .expect(201);
      expect(res.body.data.accessToken).toEqual(expect.any(String));
    });

    it('密码错误返回 401', async () => {
      const { phone } = await createUser(app);
      const res = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ phone, password: 'wrong-password' })
        .expect(401);
      expect(res.body.message).toContain('手机号或密码错误');
    });

    it('手机号未注册返回 401', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ phone: randomPhone(), password: 'whatever123' })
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
      // 独立部署：非首位注册用户默认无角色（role 可为 null）
      expect(res.body.data).toHaveProperty('role');
    });

    it('未携带令牌返回 401', async () => {
      await request(app.getHttpServer()).get('/api/v1/staff/auth/profile').expect(401);
    });
  });

  describe('PATCH /api/auth/password', () => {
    it('改密后旧令牌失效、新密码可登录', async () => {
      const { token, phone } = await createUser(app);
      const http = request(app.getHttpServer());

      await http
        .patch('/api/v1/staff/auth/password')
        .set('Authorization', `Bearer ${token}`)
        .send({
          oldPassword: 'e2e-pass-123456',
          newPassword: 'new-pass-654321',
        })
        .expect(200);

      // 旧令牌立即失效
      await http
        .get('/api/v1/staff/auth/profile')
        .set('Authorization', `Bearer ${token}`)
        .expect(401);

      // 旧密码登录失败、新密码登录成功
      await http
        .post('/api/v1/staff/auth/login')
        .send({ phone, password: 'e2e-pass-123456' })
        .expect(401);
      const relogin = await http
        .post('/api/v1/staff/auth/login')
        .send({ phone, password: 'new-pass-654321' })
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
