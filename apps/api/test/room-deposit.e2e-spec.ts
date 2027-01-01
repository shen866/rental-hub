import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember } from './helpers';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';

it('押金抵扣不动现金，收退可重试，拒绝越权、过期和超额请求', async () => {
  const { app, a, b, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    await a.run(() => createUnpaidFee(app, id, '设备费', 150.25));
    const path = '/api/v1/staff/leases/' + id + '/charges/deposit';
    const summary = async () =>
      (await api.get(path).set(a.headers).expect(200)).body.data;
    const post = (input: object) => api.post(path).set(a.headers).send(input);
    const cash = () =>
      a.run(() => db.getRepository(Payment).findBy({ leaseId: id }));
    const input = {
      type: 'DEDUCT',
      amount: 150.25,
      expectedBalance: 1000,
      expectedDueAmount: 150.25,
      requestId: randomUUID(),
    };
    const member = await createMember(app, a.headers, [
      'lease:manage',
      'bill:manage',
      'deposit:view',
    ]);
    await api.post(path).set(member.headers).send(input).expect(403);
    await api.post(path).set(b.headers).send(input).expect(404);
    expect(await summary()).toMatchObject({
      balance: 1000,
      unpaidAmount: 150.25,
      monthlyRent: 1000,
    });
    await post({ ...input, amount: 151 }).expect(400);
    const before = await cash();
    await Promise.all([post(input).expect(201), post(input).expect(201)]);
    expect(await cash()).toEqual(before);
    expect(await summary()).toMatchObject({
      balance: 849.75,
      unpaidAmount: 0,
      totalDueAmount: 0,
    });
    await post({ ...input, requestId: randomUUID() }).expect(409);
    await post({ ...input, amount: 100 }).expect(409);
    const refund = {
      type: 'REFUND',
      amount: 849.75,
      method: 'CASH',
      requestId: randomUUID(),
      expectedBalance: 849.75,
      expectedDueAmount: 0,
    };
    await post({ ...refund, amount: 850 }).expect(400);
    await post(refund).expect(201);
    await post(refund).expect(201);
    expect((await summary()).balance).toBe(0);
    const collect = {
      ...refund,
      type: 'CHARGE',
      expectedBalance: 0,
      amount: 200,
      requestId: randomUUID(),
      note: '补收',
    };
    await post(collect).expect(201);
    await post(collect).expect(201);
    expect((await summary()).balance).toBe(200);
    expect((await cash()).map((p) => p.amount).sort()).toEqual(
      [-849.75, 200, 2000].sort(),
    );
  } finally {
    await app.close();
  }
});
it('补收押金先核销原押金账单，不挪作租金', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        paymentAmount: 0,
      }),
    );
    const path = '/api/v1/staff/leases/' + id + '/charges/deposit';
    const api = request(app.getHttpServer());
    await api
      .post(path)
      .set(a.headers)
      .send({
        type: 'CHARGE',
        expectedBalance: 0,
        expectedDueAmount: 1000,
        amount: 1100,
        method: 'CASH',
        requestId: randomUUID(),
      })
      .expect(201);
    expect(
      (await api.get(path).set(a.headers).expect(200)).body.data,
    ).toMatchObject({
      balance: 1100,
      totalDueAmount: 1000,
      depositDueAmount: 0,
    });
    const bills = await a.run(() =>
      db.getRepository(Bill).findBy({ leaseId: id }),
    );
    expect(
      bills.find((b) => b.category === BillCategory.RENT)?.paidAmount,
    ).toBe(0);
    expect(
      bills
        .filter((b) => b.category === BillCategory.DEPOSIT)
        .map((b) => b.paidAmount)
        .sort(),
    ).toEqual([100, 1000]);
  } finally {
    await app.close();
  }
});

it('押金台账按公寓与权限过滤，直接退付和合同调减共享可退余额', async () => {
  const { app, a, owner } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    const path = '/api/v1/staff/leases/' + id;
    const url = path + '/charges/deposit';
    const view = await createMember(app, a.headers, [
      'lease:view',
      'bill:view',
    ]);
    expect(
      (await api.get(url).set(view.headers).expect(200)).body.data,
    ).not.toHaveProperty('balance');
    const adjust = async (depositAmount: number) => {
      const { updatedAt } = (await api.get(path).set(a.headers).expect(200))
        .body.data;
      return api
        .post(path + '/deposit')
        .set(a.headers)
        .send({ revision: updatedAt, depositAmount, reason: '调减' });
    };
    const refund = {
      requestId: randomUUID(),
      type: 'REFUND',
      expectedBalance: 1000,
      expectedDueAmount: 0,
      method: 'CASH',
      amount: 400,
    };
    await api.post(url).set(a.headers).send(refund).expect(201);
    const ledger = await api
      .post('/api/v1/staff/auth/workspace/leases')
      .set(owner.headers)
      .send({ type: 'ALL', view: 'HELD', keyword: '同名' })
      .expect(200);
    expect(ledger.body.data).toMatchObject({
      total: 1,
      roomTotal: 600,
      keyTotal: 0,
      items: [{ id, roomBalance: 600, monthlyRent: 1000 }],
    });
    expect((await adjust(200)).status).toBe(409);
    const aboveBalance = await adjust(800);
    expect(aboveBalance.status).toBe(200);
    expect(aboveBalance.body.data.remaining).toBe(0);
    const belowBalance = await adjust(500);
    expect(belowBalance.status).toBe(200);
    expect(belowBalance.body.data.remaining).toBe(-100);
    await api
      .post(url)
      .set(a.headers)
      .send({ ...refund, requestId: randomUUID(), expectedBalance: 600 })
      .expect(409);
    expect(
      (await api.get(url).set(a.headers).expect(200)).body.data.balance,
    ).toBe(600);
    const key = path + '/charges/keys';
    await api
      .post(key)
      .set(a.headers)
      .send({
        requestId: randomUUID(),
        quantity: 1,
        amount: 35.5,
        method: 'CASH',
      })
      .expect(201);
    const held = () =>
      api
        .get('/api/v1/staff/deposits?heldKeys=true')
        .set(a.headers)
        .expect(200);
    expect((await held()).body.data).toMatchObject({
      total: 1,
      items: [{ type: 'KEY', paidAmount: 35.5 }],
    });
    await api
      .post(key + '/return')
      .set(a.headers)
      .send({
        requestId: randomUUID(),
        quantity: 1,
        amount: 35.5,
        method: 'CASH',
      })
      .expect(201);
    expect((await held()).body.data.total).toBe(0);
  } finally {
    await app.close();
  }
});

it('押金 1500 抵 200 退 300，退款重试和超额请求后余额仍为 1000', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { req, id, path } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        roomDepositAmount: 1500,
      }),
    );
    const fee = await a.run(() => createUnpaidFee(app, id, '定损', 200));
    const post = (input: object) =>
      req
        .post(path + '/deposit')
        .set(a.headers)
        .send(input);
    const cash = () =>
      a.run(() => db.getRepository(Payment).findBy({ leaseId: id }));
    const before = await cash();
    await post({
      type: 'DEDUCT',
      requestId: randomUUID(),
      amount: 200,
      expectedBalance: 1500,
      expectedDueAmount: 200,
    }).expect(201);
    expect(await cash()).toEqual(before);
    expect(
      await a.run(() => db.getRepository(Bill).findOneByOrFail({ id: fee.id })),
    ).toMatchObject({ status: 'PAID' });
    const input = {
      type: 'REFUND',
      amount: 300,
      requestId: randomUUID(),
      method: 'CASH',
      expectedBalance: 1300,
      expectedDueAmount: 0,
    };
    await post(input).expect(201);
    await post(input).expect(201);
    await post({
      ...input,
      requestId: randomUUID(),
      amount: 1000.01,
      expectedBalance: 1000,
    }).expect(400);
    const summary = await req
      .get(path + '/deposit')
      .set(a.headers)
      .expect(200);
    expect(summary.body.data).toMatchObject({ balance: 1000, unpaidAmount: 0 });
    expect((await cash()).map((p) => p.amount).sort((x, y) => x - y)).toEqual([
      -300, 2500,
    ]);
  } finally {
    await app.close();
  }
});

it('直接退押300后从1500调至1000，只再退200且同号不重复', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { req, id, path } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        roomDepositAmount: 1500,
      }),
    );
    await req
      .post(path + '/deposit')
      .set(a.headers)
      .send({
        type: 'REFUND',
        amount: 300,
        requestId: randomUUID(),
        method: 'CASH',
        expectedBalance: 1500,
        expectedDueAmount: 0,
      })
      .expect(201);
    const leasePath = '/api/v1/staff/leases/' + id;
    const lease = (await req.get(leasePath).set(a.headers).expect(200)).body
      .data;
    const change = await req
      .post(leasePath + '/deposit')
      .set(a.headers)
      .send({
        revision: lease.updatedAt,
        depositAmount: 1000,
        reason: '调整约定',
      })
      .expect(200);
    expect(change.body.data.remaining).toBe(-200);
    const credit = await a.run(() =>
      db
        .getRepository(Bill)
        .findOneByOrFail({ leaseId: id, totalAmount: -200 }),
    );
    const input = { requestId: randomUUID(), amount: 200, method: 'CASH' };
    for (let attempt = 0; attempt < 2; attempt++)
      await req
        .post('/api/v1/staff/bills/' + credit.id + '/refunds')
        .set(a.headers)
        .send(input)
        .expect(201);
    const summary = await req
      .get(path + '/deposit')
      .set(a.headers)
      .expect(200);
    expect(summary.body.data.balance).toBe(1000);
    const cash = await a.run(() =>
      db.getRepository(Payment).findBy({ leaseId: id }),
    );
    expect(cash.map((p) => p.amount).sort((x, y) => x - y)).toEqual([
      -300, -200, 2500,
    ]);
  } finally {
    await app.close();
  }
});
