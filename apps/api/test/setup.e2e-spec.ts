import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp, nextPhone } from './helpers';

describe('Setup (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    app = await createTestApp(false);
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await dataSource.query(
      `UPDATE system_state SET initialized = false WHERE key = 'default'`,
    );
  });

  const validPayload = () => ({
    organizationName: 'E2E初始化组织',
    username: '初始化管理员',
    phone: nextPhone(),
    password: 'SetupPass123',
    confirmPassword: 'SetupPass123',
  });

  describe('GET /api/v1/setup/status', () => {
    it('未初始化时返回 setupRequired=true', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/setup/status')
        .expect(200);
      expect(res.body.data).toMatchObject({
        initialized: false,
        setupRequired: true,
        setupTokenRequired: false,
      });
    });
  });

  describe('SystemReadyGuard', () => {
    it('未初始化时业务接口返回 503', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/staff/auth/profile')
        .expect(503);
    });

    it('未初始化时 setup 接口不受限制', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/setup/status')
        .expect(200);
    });
  });

  describe('POST /api/v1/setup', () => {
    it('两次密码不一致返回 400', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/setup')
        .send({ ...validPayload(), confirmPassword: 'Different123' })
        .expect(400);
    });

    it('弱密码（纯数字）返回 400', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/setup')
        .send({
          ...validPayload(),
          password: '12345678',
          confirmPassword: '12345678',
        })
        .expect(400);
    });

    it('初始化成功：创建 owner 账号并更新状态，新账号可登录', async () => {
      const payload = validPayload();
      const res = await request(app.getHttpServer())
        .post('/api/v1/setup')
        .send(payload)
        .expect(201);
      expect(res.body.data.userId).toEqual(expect.any(String));

      const status = await request(app.getHttpServer())
        .get('/api/v1/setup/status')
        .expect(200);
      expect(status.body.data.initialized).toBe(true);

      const login = await request(app.getHttpServer())
        .post('/api/v1/staff/auth/login')
        .send({ phone: payload.phone, password: payload.password })
        .expect(201);
      expect(login.body.data.accessToken).toEqual(expect.any(String));
      expect(login.body.data.user.role.code).toBe('owner');

      const state = await dataSource.query(
        `SELECT "organizationName", "initializedBy" FROM "system_state" WHERE "key" = 'default'`,
      );
      expect(state[0].organizationName).toBe(payload.organizationName);
      expect(state[0].initializedBy).toBe(res.body.data.userId);
    });

    it('重复初始化返回 409', async () => {
      await dataSource.query(
        `UPDATE system_state SET initialized = true WHERE key = 'default'`,
      );
      await request(app.getHttpServer())
        .post('/api/v1/setup')
        .send(validPayload())
        .expect(409);
    });

    it('初始化完成后业务接口恢复可用', async () => {
      await dataSource.query(
        `UPDATE system_state SET initialized = true WHERE key = 'default'`,
      );
      await request(app.getHttpServer())
        .get('/api/v1/staff/auth/profile')
        .expect(401);
    });
  });
});

describe('Setup with SETUP_TOKEN (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.SETUP_TOKEN = 'e2e-setup-token';
    app = await createTestApp(false);
  });

  afterAll(async () => {
    await app.close();
    process.env.SETUP_TOKEN = '';
  });

  it('status 返回 setupTokenRequired=true', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/setup/status')
      .expect(200);
    expect(res.body.data.setupTokenRequired).toBe(true);
  });

  it('令牌错误返回 400', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/setup')
      .send({
        organizationName: 'E2E令牌组织',
        username: '管理员',
        phone: nextPhone(),
        password: 'SetupPass123',
        confirmPassword: 'SetupPass123',
        setupToken: 'wrong-token',
      })
      .expect(400);
  });

  it('令牌正确时初始化成功', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/setup')
      .send({
        organizationName: 'E2E令牌组织',
        username: '管理员',
        phone: nextPhone(),
        password: 'SetupPass123',
        confirmPassword: 'SetupPass123',
        setupToken: 'e2e-setup-token',
      })
      .expect(201);
  });
});
