import { createMember, createTestApp, createUser } from './helpers';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';

describe('团队权限与所有权交接', () => {
  let app: INestApplication;
  let owner: Awaited<ReturnType<typeof createUser>>;
  beforeAll(async () => {
    app = await createTestApp();
    owner = await createUser(app, 'owner');
  });
  afterAll(async () => {
    await app.close();
  });

  it('拆分制单、调账和付款权限，旧权限不会自动换成更大的授权', async () => {
    const http = request(app.getHttpServer());
    const staff = await createMember(app, owner.headers, [
      'expense:manage',
      'bill:manage',
      'room:edit',
      'reminder:view',
    ]);
    const id = '8d80ed62-e72e-492d-ae43-42aa8ac34d62';
    const base = '/api/v1/staff';
    for (const path of [
      `expenses/${id}/pay`,
      `expenses/${id}/void`,
      `expenses/${id}/adjust`,
      `expenses/${id}/recover`,
      `bills/${id}/differences`,
    ]) {
      await http.post(`${base}/${path}`).set(staff.headers).expect(403);
    }
    await http.patch(`${base}/rooms/${id}`).set(staff.headers).expect(403);
    await http.get(`${base}/reminders`).set(staff.headers).expect(403);
    const expense = {
      apartmentId: id,
      expenseCategory: '维修',
      amount: 12,
      occurredDate: '2026-11-28',
      method: 'CASH',
    };
    for (const data of [expense, { ...expense, paid: true }]) {
      await http
        .post(`${base}/expenses/manual`)
        .set(staff.headers)
        .send(data)
        .expect(403);
    }
  });

  it('组织级写入与读取接口均被移除，账号不能代替公寓身份', async () => {
    const http = request(app.getHttpServer());
    for (const path of [
      'users',
      'roles',
      'system-settings',
      'roles/permissions',
    ]) {
      await http
        .get('/api/v1/staff/' + path)
        .set(owner.headers)
        .expect(404);
    }
    await http
      .post('/api/v1/staff/users/members')
      .set(owner.headers)
      .expect(404);
    await http
      .get('/api/v1/staff/rooms')
      .auth(owner.token, { type: 'bearer' })
      .expect(401);
  });

  it('修改共享岗位后主岗和兼岗成员的既有会话同步收权，停用恢复不能复用旧会话', async () => {
    const http = request(app.getHttpServer());
    const base = '/api/v1/staff/apartment-admin';
    const first = await createMember(app, owner.headers, ['room:view']);
    const second = await createMember(app, owner.headers, ['lease:view']);
    const current = async (member: typeof first) =>
      (
        await http
          .get(base + '/authorization')
          .set(member.headers)
          .expect(200)
      ).body.data;
    const { roleId } = await current(first);
    const other = await current(second);
    const path = base + '/members/' + other.membershipId;
    const rooms = (member: typeof first) =>
      http.get('/api/v1/staff/rooms').set(member.headers);
    await rooms(second).expect(403);
    await http
      .put(path + '/roles')
      .set(owner.headers)
      .send({ roleId: other.roleId, additionalRoleIds: [roleId] })
      .expect(200);
    for (const member of [first, second]) await rooms(member).expect(200);
    await http
      .put(base + '/roles/' + roleId)
      .set(owner.headers)
      .send({ name: '仅查看流水', permissions: ['ledger:view'] })
      .expect(200);
    for (const member of [first, second]) {
      await rooms(member).expect(403);
      expect((await current(member)).permissions).toContain('ledger:view');
    }
    expect((await current(second)).permissions).toContain('lease:view');
    for (const disabled of [true, false]) {
      await http
        .patch(path + '/status')
        .set(owner.headers)
        .send({ disabled })
        .expect(200);
      await http
        .get(base + '/authorization')
        .set(second.headers)
        .expect(401);
    }
    await current(first);
  });

  it('相同账号的成员权限仅在获授权的公寓有效', async () => {
    const staff = await createMember(app, owner.headers, 'operator');
    const http = request(app.getHttpServer());
    await http.get('/api/v1/staff/rooms').set(staff.headers).expect(200);
    const other = await createUser(app, 'owner');
    const choices = await http
      .get('/api/v1/staff/auth/apartments')
      .auth(other.token, { type: 'bearer' })
      .expect(200);
    await http
      .post('/api/v1/staff/auth/apartment-session')
      .auth(staff.token, { type: 'bearer' })
      .send({ apartmentId: choices.body.data[0].apartmentId })
      .expect(404);
  });
});
