import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { applyAppConfig } from '../src/app.setup';
import { Role } from '../src/modules/roles/entities/role.entity';
import { User } from '../src/modules/users/entities/user.entity';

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

function signToken(userId: string): Promise<string> {
  const jwtService = new JwtService({
    secret: process.env.JWT_SECRET ?? (() => { throw new Error("JWT_SECRET is required"); })(),
  });
  return jwtService.signAsync({ sub: userId });
}

export interface TestAccount {
  token: string;
  userId: string;
  phone: string;
  orgId: string;
  /** 业务接口所需的请求头 */
  headers: Record<string, string>;
}

/**
 * 直接通过数据库创建测试用户并授予 owner 角色，返回 JWT 令牌等信息。
 */
export async function createUserAndOrg(
  app: INestApplication,
  _orgName = 'E2E测试组织',
): Promise<TestAccount> {
  const dataSource = app.get(DataSource);
  const phone = randomPhone();
  const passwordHash = await bcrypt.hash('e2e-pass-123456', 10);

  const ownerRole = await dataSource
    .getRepository(Role)
    .findOneByOrFail({ code: 'owner' });

  const user = await dataSource.getRepository(User).save(
    dataSource.getRepository(User).create({
      phone,
      username: 'E2E用户',
      passwordHash,
      roleId: ownerRole.id,
    }),
  );

  const token = await signToken(user.id);

  return {
    token,
    userId: user.id,
    phone,
    orgId: '',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
}

/** 直接通过数据库创建测试用户，返回令牌与手机号 */
export async function createUser(
  app: INestApplication,
): Promise<{ token: string; userId: string; phone: string }> {
  const dataSource = app.get(DataSource);
  const phone = randomPhone();
  const passwordHash = await bcrypt.hash('e2e-pass-123456', 10);

  const user = await dataSource.getRepository(User).save(
    dataSource.getRepository(User).create({
      phone,
      username: 'E2E用户',
      passwordHash,
    }),
  );

  const token = await signToken(user.id);

  return {
    token,
    userId: user.id,
    phone,
  };
}
