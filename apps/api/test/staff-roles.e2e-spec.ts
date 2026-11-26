import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { Role } from '../src/modules/identity/entities/role.entity';
import { User } from '../src/modules/identity/entities/user.entity';
import { createTestApp, createUser, nextPhone } from './helpers';

describe('团队权限与所有权交接', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('限制普通分配并串行交接，原令牌使用新岗位', async () => {
    const db = app.get(DataSource);
    const http = request(app.getHttpServer());
    const owner = await createUser(app, 'owner');
    const admin = await db
      .getRepository(Role)
      .findOneByOrFail({ code: 'administrator' });
    const operator = await db
      .getRepository(Role)
      .findOneByOrFail({ code: 'operator' });
    const ownerRole = await db
      .getRepository(Role)
      .findOneByOrFail({ code: 'owner' });
    const path = '/api/v1/staff/users/members';
    const login = async (roleId: string) => {
      const data = {
        account: `staff-${nextPhone()}`,
        phone: owner.phone,
        password: 'test-password-1234',
        username: '测试成员',
        roleId,
      };
      const res = await http
        .post(path)
        .set(owner.headers)
        .send(data)
        .expect(201);
      await http.post(path).set(owner.headers).send(data).expect(409);
      const token = await http
        .post('/api/v1/staff/auth/login')
        .send(data)
        .expect(201);
      return {
        id: res.body.data.id as string,
        headers: { Authorization: `Bearer ${token.body.data.accessToken}` },
      };
    };
    const first = await login(admin.id);
    const second = await login(admin.id);
    const staff = await login(operator.id);
    await http
      .patch(`${path}/${owner.userId}`)
      .set(owner.headers)
      .send({ disabled: true })
      .expect(403);
    await http
      .patch(`${path}/${staff.id}`)
      .set(first.headers)
      .send({ roleId: admin.id })
      .expect(403);
    await http
      .patch(`${path}/${staff.id}`)
      .set(owner.headers)
      .send({ roleId: ownerRole.id })
      .expect(403);
    await http.get('/api/v1/staff/users').set(staff.headers).expect(403);
    await http
      .post(`${path}/${first.id}/ownership`)
      .set(owner.headers)
      .send({ password: 'incorrect' })
      .expect(403);
    const results = await Promise.all(
      [first, second].map((user) =>
        http
          .post(`${path}/${user.id}/ownership`)
          .set(owner.headers)
          .send({ password: 'e2e-pass-123456' }),
      ),
    );
    expect(results.map((result) => result.status).sort()).toEqual([201, 403]);
    expect(await db.getRepository(User).countBy({ roleId: ownerRole.id })).toBe(
      1,
    );
    await http
      .get('/api/v1/staff/roles/permissions')
      .set(owner.headers)
      .expect(403);
  });
});
