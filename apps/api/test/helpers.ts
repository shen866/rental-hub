import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { AppModule } from '../src/app.module';
import { applyAppConfig } from '../src/app.setup';
import { Role } from '../src/modules/identity/entities/role.entity';
import { User } from '../src/modules/identity/entities/user.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { BillingEngineService } from '../src/modules/bills';

dayjs.extend(utc);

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

/**
 * 把公寓推进到可出租状态（DELIVERED）。
 *
 * 公寓默认处于 DRAFT（不可签约租户租约）：先签一份生效拿房合同
 * （约定交付日已过期，公寓进入交付逾期），再调用确认交付端点，
 * 公寓置为 DELIVERED、待收房单元统一转为可出租。
 * 返回拿房合同 ID，供需要关联断言的用例使用。
 */
export async function deliverApartment(
  app: INestApplication,
  headers: Record<string, string>,
  apartmentId: string,
): Promise<string> {
  const req = request(app.getHttpServer());
  const landlord = await req
    .post('/api/v1/staff/landlords')
    .set(headers)
    .send({ name: '交付测试房东', phone: randomPhone() })
    .expect(201);
  const startDate = dayjs.utc().subtract(5, 'year').format('YYYY-MM-DD');
  const res = await req
    .post('/api/v1/staff/master-leases')
    .set(headers)
    .send({
      apartmentId,
      landlordId: landlord.body.data.id,
      startDate,
      endDate: dayjs.utc(startDate).add(10, 'year').format('YYYY-MM-DD'),
      rentCycle: 'MONTHLY',
      rentAmount: 3000,
      depositAmount: 0,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status: 'ACTIVE',
    })
    .expect(201);
  await req
    .post(`/api/v1/staff/apartments/${apartmentId}/deliver`)
    .set(headers)
    .expect(201);
  return res.body.data.id as string;
}

/** 在签约生成待抄表账单后补写初始读数，作为后续水电算费基线。 */
export async function seedInitialReadings(
  app: INestApplication,
  leaseId: string,
  waterValue: number,
  powerValue: number,
): Promise<void> {
  const lease = await app
    .get(DataSource)
    .getRepository(Lease)
    .findOneByOrFail({ id: leaseId });
  await app
    .get(BillingEngineService)
    .saveInitialReadings(lease, waterValue, powerValue);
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
