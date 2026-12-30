import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { LeaseAmendment } from '../src/modules/leases/entities/lease-amendment.entity';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Deposit } from '../src/modules/deposit-accounts/entities/deposit.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember } from './helpers';
import { createPaidLease, createUnpaidFee } from './paid-lease.fixture';

it('续租与撤销退房同事务，保留押金、原账及续租备注，拒绝过期核对结果', async () => {
  const { app, a, b, db } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        autoRenew: false,
      }),
    );
    await a.run(() => createUnpaidFee(app, id, '设备费', 25.25));
    const path = '/api/v1/staff/leases/' + id;
    const preview = path + '/renew/preview';
    const view = await createMember(app, a.headers, ['lease:view']);
    await api.get(preview).set(view.headers).expect(403);
    await api.get(preview).set(b.headers).expect(404);
    const earlier = (await api.get(preview).set(a.headers).expect(200)).body
      .data;
    const today = startOfDay(businessToday());
    const end = today.add(1, 'year');
    const checkoutDate = today.add(2, 'day').format('YYYY-MM-DD');
    await api
      .post(path + '/checkout-plan')
      .set(a.headers)
      .send({ terminateDate: checkoutDate, terminationReason: 'MUTUAL' })
      .expect(201);
    const quote = (await api.get(preview).set(a.headers).expect(200)).body.data;
    expect(quote).toMatchObject({
      currentEndDate: end.format('YYYY-MM-DD'),
      minimumEndDate: end.add(1, 'day').format('YYYY-MM-DD'),
      suggestedEndDate: end.add(1, 'year').format('YYYY-MM-DD'),
      checkoutDate,
      monthlyRent: 1000,
    });
    const input = {
      endDate: quote.suggestedEndDate,
      expectedEndDate: quote.currentEndDate,
      expectedMonthlyRent: quote.monthlyRent,
      cancelCheckoutDate: quote.checkoutDate,
      renewalNote: '  沿用原条款  ',
    };
    const run = (override: object = {}) =>
      api
        .post(path + '/renew')
        .set(a.headers)
        .send({ ...input, ...override });
    const snapshot = () =>
      a.run(async () => ({
        bills: await db
          .getRepository(Bill)
          .find({ where: { leaseId: id }, order: { id: 'ASC' } }),
        cash: await db.getRepository(Payment).findBy({ leaseId: id }),
        deposits: await db.getRepository(Deposit).findBy({ leaseId: id }),
      }));
    const before = await snapshot();
    await api
      .post(path + '/renew')
      .set(view.headers)
      .send(input)
      .expect(403);
    await run({ cancelCheckoutDate: earlier.checkoutDate }).expect(409);
    await run({ expectedMonthlyRent: 1200 }).expect(409);
    await run({ renewalNote: '长'.repeat(301) }).expect(400);
    await run({ endDate: quote.currentEndDate }).expect(400);
    await run({
      endDate: startOfDay(quote.maximumEndDate)
        .add(1, 'day')
        .format('YYYY-MM-DD'),
    }).expect(400);
    await run({ fees: [{ name: '不存在的费用', amount: 15 }] }).expect(400);
    await a.run(async () => {
      expect(
        await db.getRepository(Room).findOneByOrFail({ roomNo: '101' }),
      ).toMatchObject({ status: 'PENDING_MOVE_OUT' });
      expect(
        (await db.getRepository(Lease).findOneByOrFail({ id })).checkoutPlan
          ?.terminateDate,
      ).toBe(checkoutDate);
      expect(
        await db.getRepository(LeaseAmendment).countBy({ leaseId: id }),
      ).toBe(0);
    });
    await run().expect(201);
    expect(await snapshot()).toEqual(before);
    const detail = (await api.get(path).set(a.headers).expect(200)).body.data;
    expect(detail).toMatchObject({
      id,
      autoRenew: false,
      occupiesRoom: true,
      checkoutPlan: null,
      amendments: [
        {
          after: {
            renewalNote: '沿用原条款',
            cancelledCheckoutDate: checkoutDate,
            endDate: input.endDate,
          },
        },
      ],
    });
    expect(detail.endDate.slice(0, 10)).toBe(input.endDate);
    await a.run(async () =>
      expect(
        (await db.getRepository(Room).findOneByOrFail({ roomNo: '101' }))
          .status,
      ).toBe('OCCUPIED'),
    );
    const next = (await api.get(preview).set(a.headers).expect(200)).body.data;
    await run({
      endDate: next.maximumEndDate,
      cancelCheckoutDate: undefined,
    }).expect(409);
    await run({
      endDate: startOfDay(next.maximumEndDate)
        .subtract(1, 'day')
        .format('YYYY-MM-DD'),
      expectedEndDate: input.endDate,
      cancelCheckoutDate: undefined,
    }).expect(201);
    const last = (await api.get(preview).set(a.headers).expect(200)).body.data;
    expect(last.minimumEndDate).toBe(last.maximumEndDate);
    expect(last.suggestedEndDate).toBe(last.maximumEndDate);
    await run({
      endDate: last.maximumEndDate,
      expectedEndDate: last.currentEndDate,
      cancelCheckoutDate: undefined,
    }).expect(201);
    await api
      .get(preview)
      .set(a.headers)
      .expect(400)
      .expect(/拿房合同期限不足/);
  } finally {
    await app.close();
  }
});

it('预约换房期间拒绝续租，目标房间仍受预留保护', async () => {
  const { app, a, db } = await createApartmentPair();
  try {
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    const target = await a.run(() =>
      db.getRepository(Room).findOneByOrFail({ roomNo: '102' }),
    );
    const api = request(app.getHttpServer());
    const path = '/api/v1/staff/leases/' + id;
    await api
      .post(path + '/transfer-plan')
      .set(a.headers)
      .send({ targetRoomId: target.id, handoverDate: businessToday() })
      .expect(201);
    await api
      .get(path + '/renew/preview')
      .set(a.headers)
      .expect(400);
    await api
      .post(path + '/renew')
      .set(a.headers)
      .send({
        endDate: startOfDay(businessToday())
          .add(2, 'year')
          .format('YYYY-MM-DD'),
      })
      .expect(409);
    await a.run(async () =>
      expect(
        (await db.getRepository(Lease).findOneByOrFail({ id }))
          .plannedTransferRoomId,
      ).toBe(target.id),
    );
  } finally {
    await app.close();
  }
});
