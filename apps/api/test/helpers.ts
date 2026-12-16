import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { hashPassword } from '../src/common/utils/password.util';
import { AppModule } from '../src/app.module';
import { applyAppConfig } from '../src/app.setup';
import { useApartmentRuntime } from './postgres.setup';
import { randomUUID } from 'node:crypto';
import { ApartmentSessionService } from '../src/modules/identity';
import {
  businessContext,
  systemContext,
} from '../src/shared/database/business-context';
import { User } from '../src/modules/identity/entities/user.entity';

dayjs.extend(utc);

/** 已应用全局配置（前缀/管道/过滤器/拦截器）的测试应用 */
export async function createTestApp(
  initialized = true,
): Promise<INestApplication> {
  if (businessContext.getStore())
    return businessContext.exit(() => createTestApp(initialized));
  await useApartmentRuntime();
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  applyAppConfig(app);
  await app
    .get(DataSource)
    .query(`UPDATE system_state SET initialized = $1 WHERE key = 'default'`, [
      initialized,
    ]);
  // 共用一个回环监听端口，避免并发请求之间关闭并复用临时监听器。
  await app.listen(0, '127.0.0.1');
  return app;
}

let phoneSequence = 0;

/** 在当前测试文件的临时库内生成唯一手机号。 */
export function nextPhone(): string {
  return `13${String(++phoneSequence).padStart(9, '0')}`;
}

/** 签订生效拿房合同，使公寓和房间自动可出租；返回拿房合同 ID。 */
export async function activateApartment(
  app: INestApplication,
  headers: Record<string, string>,
  apartmentId: string,
  rentStartDate?: string,
): Promise<string> {
  const req = request(app.getHttpServer());
  const landlord = await req
    .post('/api/v1/staff/landlords')
    .set(headers)
    .send({ name: '合同测试房东', phone: nextPhone() })
    .expect(201);
  const startDate = dayjs.utc().subtract(5, 'year').format('YYYY-MM-DD');
  const res = await req
    .post('/api/v1/staff/master-leases')
    .set(headers)
    .send({
      apartmentId,
      landlordId: landlord.body.data.id,
      confirmTakeover: true,
      startDate,
      endDate: dayjs.utc(startDate).add(10, 'year').format('YYYY-MM-DD'),
      rentStartDate,
      rentCycle: 'MONTHLY',
      rentAmount: 3000,
      depositAmount: 0,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status: 'ACTIVE',
    })
    .expect(201);
  return res.body.data.id as string;
}

/** 创建测试账号，使用应用配置签发令牌，按需授予 owner 角色。 */
export async function createUser(
  app: INestApplication,
  role?: 'owner' | 'operator' | 'administrator' | 'partner' | string[],
) {
  const db = app.get(DataSource);
  const phone = nextPhone();
  const passwordHash = await hashPassword(
    'e2e-pass-123456',
    app.get(ConfigService),
  );
  const user = await db.getRepository(User).save({
    account: `staff-${phone}`,
    phone,
    username: 'E2E用户',
    passwordHash,
  });
  const token = await app
    .get(JwtService)
    .signAsync({ sub: user.id, scope: 'account', sessionVersion: 0 });
  const headers = { Authorization: 'Bearer ' + token };
  if (role === 'owner') {
    await db.query(
      `INSERT INTO platform_grants ("userId",permission,"grantedBy") VALUES ($1,'create',$1)`,
      [user.id],
    );
    await provision(app, headers);
  } else if (role && activeId) {
    let code: string;
    if (Array.isArray(role)) {
      code = randomUUID();
      await db.query(
        `INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$2,$2,$3,false)`,
        [activeId, code, role],
      );
    } else code = role;
    await db.query(
      `WITH member AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id)
    INSERT INTO apartment_member_roles SELECT $1,member.id,r.id,true FROM member,apartment_roles r WHERE r."apartmentId"=$1 AND r.code=$3`,
      [activeId, user.id, code],
    );
    const session = await app
      .get(ApartmentSessionService)
      .issue(
        Object.assign(new User(), { id: user.id, sessionVersion: 0 }),
        activeId,
      );
    headers.Authorization = 'Bearer ' + session.apartmentToken;
  }
  return {
    token,
    userId: user.id,
    account: `staff-${phone}`,
    phone,
    headers,
  };
}

let activeId: string;

/** 使用账号建寓并进入真实公寓会话，后续请求沿用返回的公寓令牌。 */
export async function provision(
  app: INestApplication,
  headers: Record<string, string>,
  name = '费用-' + randomUUID(),
  address = '测试',
) {
  const jwt = app.get(JwtService);
  const { sub, sessionVersion } = jwt.verify<{
    sub: string;
    sessionVersion: number;
  }>(headers.Authorization.slice(7));
  const account = await jwt.signAsync({
    sub,
    sessionVersion,
    scope: 'account',
  });
  const req = request(app.getHttpServer());
  const { body } = await req
    .post('/api/v1/staff/auth/apartments')
    .auth(account, { type: 'bearer' })
    .send({ name, address, requestId: randomUUID() })
    .expect(201);
  const id = body.data.apartmentId as string;
  const session = await req
    .post('/api/v1/staff/auth/apartment-session')
    .auth(account, { type: 'bearer' })
    .send({ apartmentId: id })
    .expect(201);
  headers.Authorization = 'Bearer ' + session.body.data.apartmentToken;
  activeId = id;
  const context = businessContext.getStore();
  if (context)
    Object.assign(context, systemContext(id, 0), {
      actorId: sub,
      membershipId: session.body.data.membershipId,
    });
  return id;
}

/** 用例中的仓储断言与服务直调绑定当前测试公寓。HTTP 请求独立走真实鉴权。 */
export function enterFixture() {
  const context = activeId
    ? systemContext(activeId, 0)
    : { apartmentId: '', authorizeAndBind: async () => {} };
  businessContext.enterWith(context);
  return activeId;
}
