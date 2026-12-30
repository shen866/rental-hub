import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { createPaidLease } from './paid-lease.fixture';
import { createMember } from './helpers';
import { createApartmentPair } from './apartment-pair.fixture';

it('临时收费只生成待收，当天交还试算无预约，确认后合并欠款并释放租约', async () => {
  const { app, a, b, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    const path = '/api/v1/staff/leases/' + id;
    const lease = async () =>
      (await api.get(path).set(a.headers).expect(200)).body.data;
    const url = path + '/charges/incidental';
    const input = {
      name: '清洁费',
      date: businessToday(),
      requestId: randomUUID(),
      deferred: true,
      amount: 45.25,
    };
    const clerk = await createMember(app, a.headers, [
      'lease:view',
      'bill:manage',
      'bill:view',
    ]);
    await api.post(url).set(b.headers).send(input).expect(404);
    await api
      .post(url)
      .set(clerk.headers)
      .send({ ...input, deferred: false, method: 'CASH' })
      .expect(403);
    const submit = () =>
      api.post(url).set(clerk.headers).send(input).expect(201);
    const [one, two] = await Promise.all([submit(), submit()]);
    expect(one.body.data).toMatchObject({
      id: two.body.data.id,
      totalAmount: 45.25,
      paidAmount: 0,
    });
    await api
      .post(url)
      .set(a.headers)
      .send({ ...input, amount: 100 })
      .expect(409);
    const quote = path + '/checkout-plan/payment-quote';
    const inspection = {
      handoverToday: businessToday(),
      handoverReason: 'MUTUAL',
      finalWaterReading: 0,
      finalPowerReading: 0,
      damageDeduction: 0,
    };
    await api
      .post(quote)
      .set(a.headers)
      .send({ ...inspection, handoverToday: '2000-01-01' })
      .expect(400);
    const preview = await api
      .post(quote)
      .set(a.headers)
      .send(inspection)
      .expect(201);
    expect(preview.body.data).toMatchObject({
      netAmount: -954.75,
      mergedAmount: 45.25,
    });
    expect((await lease()).checkoutPlan).toBeFalsy();
    expect((await lease()).occupiesRoom).toBe(true);
    const cash = () =>
      a.run(() => db.getRepository(Payment).findBy({ leaseId: id }));
    expect(await cash()).toHaveLength(1);
    const settle = path + '/checkout-plan/settle';
    await api.post(settle).set(a.headers).send(inspection).expect(400);
    await api
      .post(settle)
      .set(a.headers)
      .send({ ...inspection, expectedNetAmount: -954.75, refundMethod: 'CASH' })
      .expect(201);
    expect((await lease()).occupiesRoom).toBe(false);
    expect((await cash()).map((p) => p.amount).sort()).toEqual([-954.75, 2000]);
  } finally {
    await app.close();
  }
});
it('合同月租、期限及已核对的退房预约一同提交，试算与失败不改合同', async () => {
  const { app, a } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    const path = '/api/v1/staff/leases/' + id;
    const get = async () =>
      (await api.get(path).set(a.headers).expect(200)).body.data;
    const today = businessToday();
    const endDate = startOfDay(today).add(8, 'month').format('YYYY-MM-DD');
    await api
      .post(path + '/checkout-plan')
      .set(a.headers)
      .send({ terminateDate: today, terminationReason: 'MUTUAL' })
      .expect(201);
    const lease = await get();
    const input = {
      rentAmount: 1200,
      endDate,
      leaseRevision: lease.updatedAt,
      effectiveDate: today,
      reason: '协商调租',
      cancelCheckoutDate: today,
    };
    const url = path + '/amendments';
    const preview = await api
      .post(url + '/preview')
      .set(a.headers)
      .send(input)
      .expect(200);
    await api
      .post(url)
      .set(a.headers)
      .send({ ...input, expectedEffectiveDate: '2000-01-01' })
      .expect(409);
    expect((await get()).checkoutPlan.terminateDate).toBe(today);
    expect((await get()).endDate).toBe(lease.endDate);
    await api
      .post(url)
      .set(a.headers)
      .send({
        ...input,
        expectedEffectiveDate: preview.body.data.effectiveDate,
      })
      .expect(204);
    const updated = await get();
    expect(updated.endDate.slice(0, 10)).toBe(endDate);
    expect(updated.checkoutPlan).toBeFalsy();
    expect(updated.rentChanges).toEqual(
      expect.arrayContaining([expect.objectContaining({ rentAmount: 1200 })]),
    );
    await api.post(url).set(a.headers).send(input).expect(409);
  } finally {
    await app.close();
  }
});
