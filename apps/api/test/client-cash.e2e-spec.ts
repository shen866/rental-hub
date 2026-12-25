import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember } from './helpers';
import { createPaidLease } from './paid-lease.fixture';

const base = '/api/v1/staff/';

it('按收款请求号核对，保持原公寓隔离并拒绝无权限读取', async () => {
  const { app, a, b, db } = await createApartmentPair();
  try {
    const payment = await a.run(async () => {
      await createPaidLease(app, a.headers, { currentApartment: true });
      return db.getRepository(Payment).findOneByOrFail({});
    });
    const member = await createMember(app, a.headers, ['room:view']);
    const find = (
      headers: Record<string, string>,
      requestId = payment.requestId,
    ) =>
      request(app.getHttpServer())
        .get(base + 'payments')
        .set(headers)
        .query({ requestId });
    expect((await find(a.headers).expect(200)).body.data.items).toMatchObject([
      { id: payment.id },
    ]);
    expect(
      (await find(a.headers, randomUUID()).expect(200)).body.data.total,
    ).toBe(0);
    expect((await find(b.headers).expect(200)).body.data.total).toBe(0);
    await find(member.headers).expect(403);
    await find(a.headers, 'invalid').expect(400);
  } finally {
    await app.close();
  }
});

it('收款重放只记一笔，撤权后旧公寓令牌不能继续收款', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        paymentAmount: 0,
      }),
    );
    const member = await createMember(app, a.headers, [
      'payment:collect',
      'bill:view',
    ]);
    const requestId = randomUUID();
    const pay = (key: string, amount: number) =>
      request(app.getHttpServer())
        .post(base + 'leases/' + id + '/payments')
        .set(member.headers)
        .send({ requestId: key, method: 'CASH', amount });
    const one = await pay(requestId, 125).expect(201);
    const replay = await pay(requestId, 125).expect(201);
    expect(one.body.data[0].id).toBe(replay.body.data[0].id);
    await pay(requestId, 126).expect(409);
    await db.query(
      'UPDATE apartment_members SET "disabledAt"=now(),"sessionVersion"="sessionVersion"+1 WHERE "userId"=$1 AND "apartmentId"=$2',
      [member.userId, a.id],
    );
    expect([401, 403]).toContain((await pay(randomUUID(), 20)).status);
    await a.run(async () =>
      expect(
        await db.getRepository(Payment).findBy({ leaseId: id }),
      ).toMatchObject([{ requestId, amount: 125 }]),
    );
  } finally {
    await app.close();
  }
});

it('收款岗位撤权后，旧表单和重新登录的公寓会话均无法收款，账单与分摊不变', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { req, id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        paymentAmount: 125,
      }),
    );
    const member = await createMember(app, a.headers, [
      'bill:view',
      'payment:collect',
    ]);
    const auth = base + 'auth/';
    const admin = base + 'apartment-admin/';
    const current = await req
      .get(admin + 'authorization')
      .set(member.headers)
      .expect(200);
    expect(current.body.data.permissions).toContain('payment:collect');
    const payload = { requestId: randomUUID(), amount: 20, method: 'CASH' };
    const submit = (headers: Record<string, string>) =>
      req
        .post(base + 'leases/' + id + '/payments')
        .set(headers)
        .send(payload);
    const ledger = () =>
      a.run(async () => ({
        bills: await db.query(
          'SELECT * FROM bills WHERE "leaseId"=$1 ORDER BY id',
          [id],
        ),
        allocations: await db.query(
          'SELECT * FROM payment_allocations ORDER BY id',
        ),
        payments: await db.getRepository(Payment).findBy({ leaseId: id }),
        requests: await db.query(
          'SELECT * FROM cash_request_ids ORDER BY "requestId"',
        ),
      }));
    const before = await ledger();
    expect(before.payments).toMatchObject([{ amount: 125 }]);
    expect(before.allocations.length).toBeGreaterThan(0);
    await req
      .put(admin + 'roles/' + current.body.data.roleId)
      .set(a.headers)
      .send({ name: '账单只读', permissions: ['bill:view'] })
      .expect(200);
    await submit(member.headers).expect(403);
    const login = await req
      .post(auth + 'login')
      .send({ account: member.account, password: 'e2e-pass-123456' })
      .expect(201);
    const session = await req
      .post(auth + 'apartment-session')
      .auth(login.body.data.accessToken, { type: 'bearer' })
      .send({ apartmentId: a.id })
      .expect(201);
    const fresh = {
      Authorization: 'Bearer ' + session.body.data.apartmentToken,
    };
    const after = await req
      .get(admin + 'authorization')
      .set(fresh)
      .expect(200);
    expect(after.body.data.permissions).toContain('bill:view');
    expect(after.body.data.permissions).not.toContain('payment:collect');
    await submit(fresh).expect(403);
    expect(await ledger()).toEqual(before);
    await submit(a.headers).expect(201);
    expect((await ledger()).payments).toHaveLength(2);
  } finally {
    await app.close();
  }
});
