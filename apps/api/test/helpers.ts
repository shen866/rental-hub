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
  depositAmount = 0,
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
      depositAmount,
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      status: 'ACTIVE',
    })
    .expect(201);
  return res.body.data.id as string;
}

/** creator 仅有建寓额度，owner 额外创建公寓并进入经营会话。 */
export async function createUser(
  app: INestApplication,
  role?: 'owner' | 'creator',
) {
  const db = app.get(DataSource);
  const phone = nextPhone();
  const passwordHash = await hashPassword(
    'e2e-pass-123456',
    app.get(ConfigService),
  );
  const user = await db.getRepository(User).save({
    loginId: randomUUID(),
    account: `staff-${phone}`,
    phone,
    username: 'E2E用户',
    passwordHash,
  });
  const token = await app.get(JwtService).signAsync({
    sub: user.id,
    scope: 'account',
    sessionVersion: 0,
    loginId: user.loginId,
  });
  const headers = { Authorization: 'Bearer ' + token };
  if (role) {
    await db.query(
      `INSERT INTO user_quotas ("userId",apartments,members,rooms) VALUES ($1,-1,-1,-1)`,
      [user.id],
    );
  }
  const session =
    role === 'owner' ? await createApartment(app, headers) : { headers };
  return {
    token,
    loginId: user.loginId,
    userId: user.id,
    account: user.account,
    phone,
    headers: session.headers,
  };
}

/** 从指定会话读取归属，避免依赖其他用例最近创建的公寓。 */
function apartmentContext(
  app: INestApplication,
  headers: Record<string, string>,
) {
  const { apartmentId, accessVersion, membershipId, sub } = app
    .get(JwtService)
    .verify<{
      apartmentId: string;
      accessVersion: number;
      membershipId: string;
      sub: string;
    }>(headers.Authorization.slice(7));
  if (!apartmentId || !membershipId) throw new Error('需要公寓会话');
  return {
    ...systemContext(apartmentId, accessVersion),
    actorId: sub,
    membershipId,
  };
}

/** 显式指定成员所在公寓，使用独立账号和公寓令牌。 */
export async function createMember(
  app: INestApplication,
  headers: Record<string, string>,
  role:
    | 'operator'
    | 'administrator'
    | 'partner'
    | 'partner_rec'
    | 'partner_e'
    | 'partner_r'
    | string[],
) {
  const { apartmentId } = apartmentContext(app, headers);
  const db = app.get(DataSource);
  const member = await createUser(app);
  let code: string;
  if (Array.isArray(role)) {
    code = randomUUID();
    await db.query(
      `INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$2,$2,$3,false)`,
      [apartmentId, code, role],
    );
  } else code = role;
  await db.query(
    `WITH member AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id)
    INSERT INTO apartment_member_roles SELECT $1,member.id,r.id,true FROM member,apartment_roles r WHERE r."apartmentId"=$1 AND r.code=$3`,
    [apartmentId, member.userId, code],
  );
  const session = await app.get(ApartmentSessionService).issue(
    Object.assign(new User(), {
      id: member.userId,
      sessionVersion: 0,
      loginId: member.loginId,
    }),
    apartmentId,
  );

  return {
    ...member,
    headers: { Authorization: 'Bearer ' + session.apartmentToken },
  };
}

/** 使用账号建寓并进入真实公寓会话，后续请求沿用返回的公寓令牌。 */
export async function createApartment(
  app: INestApplication,
  headers: Record<string, string>,
  name = '费用-' + randomUUID(),
  address = '测试',
) {
  const jwt = app.get(JwtService);
  const { sub, sessionVersion, loginId } = jwt.verify<{
    loginId: string;
    sub: string;
    sessionVersion: number;
  }>(headers.Authorization.slice(7));
  const account = await jwt.signAsync({
    sub,
    sessionVersion,
    loginId,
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

  const apartmentHeaders = {
    Authorization: 'Bearer ' + session.body.data.apartmentToken,
  };
  const context = apartmentContext(app, apartmentHeaders);
  return {
    id,
    headers: apartmentHeaders,
    membershipId: context.membershipId,
    run: <T>(action: () => T) => businessContext.run(context, action),
  };
}

/** 单寓流程显式切换当前用例的 HTTP 与仓储身份。多寓并行使用 createApartment。 */
export async function switchToNewApartment(
  app: INestApplication,
  headers: Record<string, string>,
  name?: string,
  address?: string,
) {
  const context = businessContext.getStore();
  if (!context) throw new Error('请先绑定用例上下文');
  const apartment = await createApartment(app, headers, name, address);
  Object.assign(context, apartmentContext(app, apartment.headers));
  headers.Authorization = apartment.headers.Authorization;
  return apartment.id;
}

/** 用例中的仓储断言与服务直调绑定显式传入的公寓，HTTP 请求独立走真实鉴权。 */
export function enterFixture(
  app: INestApplication,
  headers: Record<string, string>,
) {
  const context = apartmentContext(app, headers);
  businessContext.enterWith(context);
  return context.apartmentId;
}
