import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { applyAppConfig } from '../src/app.setup';
import { createTestApp, randomPhone } from './helpers';

/**
 * 系统首次初始化（setup 向导）e2e。
 * 全局测试库在 global-setup 中默认置为已初始化；本文件在用例内显式重置状态，
 * e2e 串行执行（maxWorkers: 1），afterAll 恢复已初始化状态，不影响其他测试文件。
 */
describe('Setup (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  async function setInitialized(initialized: boolean): Promise<void> {
    await dataSource.query(
      `UPDATE "system_state"
       SET "initialized" = $1,
           "initializedAt" = CASE WHEN $1 THEN now() ELSE NULL END,
           "initializedBy" = NULL,
           "organizationName" = NULL
       WHERE "key" = 'default'`,
      [initialized],
    );
  }

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    await setInitialized(false);
  });

  afterAll(async () => {
    await setInitialized(true);
    await app.close();
  });

  const validPayload = () => ({
    organizationName: 'E2E初始化组织',
    username: '初始化管理员',
    phone: randomPhone(),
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
      await request(app.getHttpServer())
        .post('/api/v1/setup')
        .send(validPayload())
        .expect(409);
    });

    it('初始化完成后业务接口恢复可用', async () => {
      // 上一用例已完成初始化，未携带令牌时业务接口应返回 401 而非 503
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
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    applyAppConfig(app);
    await app.init();
    await app
      .get(DataSource)
      .query(
        `UPDATE "system_state" SET "initialized" = false, "initializedAt" = NULL, "initializedBy" = NULL WHERE "key" = 'default'`,
      );
  });

  afterAll(async () => {
    await app
      .get(DataSource)
      .query(
        `UPDATE "system_state" SET "initialized" = true, "initializedAt" = now() WHERE "key" = 'default'`,
      );
    await app.close();
    delete process.env.SETUP_TOKEN;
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
        phone: randomPhone(),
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
        phone: randomPhone(),
        password: 'SetupPass123',
        confirmPassword: 'SetupPass123',
        setupToken: 'e2e-setup-token',
      })
      .expect(201);
  });
});
