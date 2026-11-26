import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, nextPhone } from './helpers';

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
        account: `staff-${nextPhone()}`,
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
        account: `staff-${nextPhone()}`,
        password: 'SetupPass123',
        confirmPassword: 'SetupPass123',
        setupToken: 'e2e-setup-token',
      })
      .expect(201);
  });
});
