import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { applyAppConfig } from '../src/app.setup';

/** 已应用全局配置（前缀/管道/过滤器/拦截器）的测试应用 */
export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  applyAppConfig(app);
  await app.init();
  return app;
}

/** 生成随机中国大陆手机号（13 开头 + 9 位随机数字） */
export function randomPhone(): string {
  return `13${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
}

export interface TestAccount {
  token: string;
  userId: string;
  phone: string;
  orgId: string;
  /** 业务接口所需的两个请求头 */
  headers: Record<string, string>;
}

/**
 * 注册一个全新的随机手机号用户并创建一个组织（创建者为 owner），
 * 返回令牌与组织上下文。每个 spec 用独立账号隔离数据。
 */
export async function createUserAndOrg(
  app: INestApplication,
  orgName = 'E2E测试组织',
): Promise<TestAccount> {
  const http = request(app.getHttpServer());
  const phone = randomPhone();
  const password = 'e2e-pass-123456';

  const registerRes = await http
    .post('/api/auth/register')
    .send({ phone, username: 'E2E用户', password })
    .expect(201);
  const token: string = registerRes.body.data.accessToken;
  const userId: string = registerRes.body.data.user.id;

  const orgRes = await http
    .post('/api/organizations')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: `${orgName}-${phone}` })
    .expect(201);
  const orgId: string = orgRes.body.data.id;

  return {
    token,
    userId,
    phone,
    orgId,
    headers: {
      Authorization: `Bearer ${token}`,
      'x-organization-id': orgId,
    },
  };
}

/** 仅注册用户（不建组织），返回令牌与手机号 */
export async function createUser(
  app: INestApplication,
): Promise<{ token: string; userId: string; phone: string }> {
  const http = request(app.getHttpServer());
  const phone = randomPhone();
  const registerRes = await http
    .post('/api/auth/register')
    .send({ phone, username: 'E2E用户', password: 'e2e-pass-123456' })
    .expect(201);
  return {
    token: registerRes.body.data.accessToken,
    userId: registerRes.body.data.user.id,
    phone,
  };
}
