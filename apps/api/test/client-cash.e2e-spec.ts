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
