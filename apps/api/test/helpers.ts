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
import { Role } from '../src/modules/identity/entities/role.entity';
import { User } from '../src/modules/identity/entities/user.entity';

dayjs.extend(utc);

/** 已应用全局配置（前缀/管道/过滤器/拦截器）的测试应用 */
export async function createTestApp(
  initialized = true,
): Promise<INestApplication> {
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
  role?: 'owner' | 'operator' | 'administrator',
) {
  const db = app.get(DataSource);
  const phone = nextPhone();
  const passwordHash = await hashPassword(
    'e2e-pass-123456',
    app.get(ConfigService),
  );
  const owner =
    role && (await db.getRepository(Role).findOneByOrFail({ code: role }));
  const user = await db.getRepository(User).save({
    account: `staff-${phone}`,
    phone,
    username: 'E2E用户',
    passwordHash,
    roleId: owner?.id,
  });
  const token = await app.get(JwtService).signAsync({ sub: user.id });
  return {
    token,
    userId: user.id,
    account: `staff-${phone}`,
    phone,
    headers: { Authorization: `Bearer ${token}` },
  };
}
