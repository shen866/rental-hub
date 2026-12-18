import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import {
  Expense,
  ExpenseStatus,
} from '../src/modules/expenses/entities/expense.entity';
import { Disbursement } from '../src/modules/expenses/entities/disbursement.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';
import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
} from './helpers';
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
    const actor = await createUser(app, 'owner');
    enterFixture(app, actor.headers);
    const f = await createPaidLease(app, actor.headers);
    const db = app.get(DataSource).manager;
    const staff = await createMember(app, actor.headers, [
      'expense:manage',
      'bill:manage',
      'room:edit',
      'reminder:view',
    ]);
    const permitted = await createMember(app, actor.headers, [
      'expense:manage',
      'expense:adjust',
      'disbursement:pay',
      'disbursement:correct',
      'bill:adjust',
      'room:manage',
      'room:view',
    ]);
    const base = '/api/v1/staff/';
    const expense = {
      apartmentId: f.apartmentId,
      expenseCategory: '维修',
      amount: 12,
      occurredDate: '2026-11-28',
      method: 'CASH',
    };
    const post = (
      path: string,
      data: object,
      headers: Record<string, string>,
    ) =>
      http
        .post(base + path)
        .set(headers)
        .send(data);
    const create = async () =>
      (
        await post(
          'expenses/manual',
          { ...expense, paid: false },
          staff.headers,
        ).expect(201)
      ).body.data.id as string;
    const payable = await create(),
      voidable = await create(),
      excess = await create();
    await db.update(Expense, excess, {
      openingPaidAmount: 14,
      paidAmount: 14,
      status: ExpenseStatus.REFUND_PENDING,
    });
    const fee = await createUnpaidFee(app, f.id, '维修费', 100);
    const room = await db.findOneByOrFail(Room, { roomNo: '102' });
    const requests = [
      [
        'expenses/' + payable + '/adjust',
        { ...expense, revision: 0, amount: 15, reason: '更正金额' },
      ],
      [
        'expenses/' + payable + '/pay',
        { requestId: randomUUID(), amount: 10, method: 'CASH' },
      ],
      ['expenses/' + voidable + '/void', {}],
      [
        'expenses/' + excess + '/recover',
        { requestId: randomUUID(), amount: 2, method: 'CASH' },
      ],
      [
        'bills/' + fee.id + '/differences',
        {
          requestId: randomUUID(),
          amount: 10,
          revision: fee.revision,
          reason: '减免',
          type: 'REDUCTION',
        },
      ],
      ['expenses/manual', expense],
      ['expenses/manual', { ...expense, paid: true }],
    ] as const;
    const roomPath = base + 'rooms/' + room.id;
    const order = { id: 'ASC' } as const;
    const state = async () => ({
      rooms: await db.find(Room, { order }),
      bills: await db.find(Bill, { order }),
      expenses: await db.find(Expense, { order }),
      cash: await db.find(Disbursement, { order }),
    });
    const before = await state();
    for (const [path, body] of requests)
      await post(path, body, staff.headers).expect(403);
    await http
      .patch(roomPath)
      .set(staff.headers)
      .send({ floor: 2 })
      .expect(403);
    await http
      .get(base + 'reminders')
      .set(staff.headers)
      .expect(403);
    expect(await state()).toEqual(before);
    for (const [path, body] of requests)
      await post(path, body, permitted.headers).expect(201);
    await http
      .patch(roomPath)
      .set(permitted.headers)
      .send({ floor: 2 })
      .expect(200);
    await http
      .get(base + 'reminders')
      .set(permitted.headers)
      .expect(200);
    expect(await db.findOneByOrFail(Expense, { id: payable })).toMatchObject({
      totalAmount: 15,
      paidAmount: 10,
    });
    expect(await db.findOneByOrFail(Expense, { id: excess })).toMatchObject({
      paidAmount: 12,
    });
    expect(await db.findOneByOrFail(Expense, { id: voidable })).toMatchObject({
      status: 'VOID',
    });
    expect(await db.findBy(Bill, { adjustsBillId: fee.id })).toMatchObject([
      { totalAmount: -10 },
    ]);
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
