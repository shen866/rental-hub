import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Bill, BillStatus } from '../src/modules/bills/entities/bill.entity';
import { Booking } from '../src/modules/bookings/entities/booking.entity';
import { operatingReceiptEntriesSql } from '../src/modules/bills/utils/operating-receipts';
import { createApartmentPair } from './apartment-pair.fixture';
import { createPaidLease } from './paid-lease.fixture';
import { createMember } from './helpers';

it('挂牌资料、跨寓整单筛选、无定金锁房与定金原路退款', async () => {
  const { app, a, b, db, owner } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const base = '/api/v1/staff/';
    const today = businessToday();
    const day = (n: number) =>
      startOfDay(today).add(n, 'day').format('YYYY-MM-DD');
    const { id } = await a.run(() =>
      createPaidLease(app, a.headers, {
        currentApartment: true,
        paymentAmount: 0,
        startDate: today,
      }),
    );
    const rooms = await a.run(() =>
      db.getRepository(Room).find({ order: { roomNo: 'ASC' } }),
    );
    const changes = rooms.map((r) => ({
      id: r.id,
      targetRent: 1300,
      direction: '南',
      layout: '两室一厅',
      area: 56.6,
    }));
    const batch = (rooms: object[]) =>
      api
        .patch(base + 'apartments/' + a.id + '/rooms/rents')
        .set(a.headers)
        .send({ rooms });
    await batch(changes).expect(200);
    await batch([
      { id: rooms[0].id, area: 42 },
      { id: randomUUID(), area: 42 },
    ]).expect(404);
    await batch([{ id: rooms[1].id, area: 42 }]).expect(200);
    expect(
      await a.run(() =>
        db.getRepository(Room).find({ order: { roomNo: 'ASC' } }),
      ),
    ).toMatchObject([changes[0], { ...changes[1], area: 42 }]);
    const list = (q: object) =>
      api
        .post(base + 'auth/workspace/statements')
        .set(owner.headers)
        .send({ type: 'ALL', requireComplete: true, ...q });
    const all = (await list({ leaseId: id, keyword: '同名' }).expect(200)).body
      .data;
    expect(all.total).toBeGreaterThan(0);
    const filtered = (
      await list({ from: today, to: today, kind: '房租' }).expect(200)
    ).body.data;
    expect(filtered.collectibleAmount).toEqual(all.collectibleAmount);
    expect((await list({ from: day(1) }).expect(200)).body.data.total).toBe(0);
    await list({ from: day(1), to: today }).expect(400);
    const bill = await a.run(() =>
      db
        .getRepository(Bill)
        .findOneByOrFail({ leaseId: id, status: BillStatus.UNPAID }),
    );
    const billPath = base + 'bills/' + bill.id;
    await api
      .post(billPath + '/write-off')
      .set(a.headers)
      .send({ note: '核销测试' })
      .expect(201);
    const restore = (headers: Record<string, string>) =>
      api
        .post(billPath + '/restore')
        .set(headers)
        .send({ note: '恢复测试' });
    await restore(b.headers).expect(404);
    await restore(a.headers).expect(201);
    await restore(a.headers).expect(400);
    expect(
      await a.run(() =>
        db.getRepository(Bill).findOneByOrFail({ id: bill.id }),
      ),
    ).toMatchObject({
      paidAmount: bill.paidAmount,
      status: bill.status,
      revision: bill.revision + 2,
    });
    expect(
      (await list({ leaseId: id }).expect(200)).body.data.collectibleAmount,
    ).toEqual(all.collectibleAmount);
    const path = base + 'bookings';
    const roomId = rooms[1].id;
    const input = {
      contactName: '测试',
      phone: '13800000011',
      checkInDate: day(2),
      roomId,
      requestId: randomUUID(),
    };
    const free = (
      await api
        .post(path + '/reserve')
        .set(a.headers)
        .send(input)
        .expect(201)
    ).body.data;
    expect(free.depositAmount).toBeNull();
    const paid = () =>
      api
        .post(path)
        .set(a.headers)
        .send({
          ...input,
          requestId: randomUUID(),
          depositAmount: 200,
          depositMethod: 'CASH',
        });
    await paid().expect(400);
    await api
      .patch(path + '/' + free.id + '/close')
      .set(a.headers)
      .expect(200);
    const booked = (await paid().expect(201)).body.data;
    const url = path + '/' + booked.id;
    const edit = {
      ...input,
      revision: 1,
      checkInDate: day(3),
      note: '变更日期',
    };
    await api.patch(url).set(a.headers).send(edit).expect(200);
    await api.patch(url).set(a.headers).send(edit).expect(409);
    const refund = (headers: Record<string, string>, amount = 200) =>
      api
        .patch(url + '/refund')
        .set(headers)
        .send({ revision: 2, amount });
    const member = await createMember(app, a.headers, ['lease:manage']);
    await refund(member.headers).expect(403);
    await refund(b.headers).expect(404);
    await refund(a.headers, 199).expect(409);
    await Promise.all([
      refund(a.headers).expect(200),
      refund(a.headers).expect(200),
    ]);
    expect(
      (
        await a.run(() =>
          db.getRepository(Booking).findOneByOrFail({ id: booked.id }),
        )
      ).refundedAt,
    ).toBeTruthy();
    await api
      .get(url + '/history')
      .set(b.headers)
      .expect(404);
    const history = await api
      .get(url + '/history')
      .set(a.headers)
      .expect(200);
    expect(
      history.body.data.map((event: { action: string }) => event.action),
    ).toEqual(['booking.refund', 'booking.change']);
    expect(history.body.data[1]).toMatchObject({
      previous: input.checkInDate,
      checkInDate: edit.checkInDate,
      note: edit.note,
    });
    expect(history.body.data[1]).not.toHaveProperty('details');
    const cash = await a.run(() =>
      db.query<{ amount: string }[]>(
        'SELECT amount FROM (' +
          operatingReceiptEntriesSql +
          ') entries WHERE "roomId"=$1 ORDER BY amount',
        [roomId],
      ),
    );
    expect(cash.map((r) => Number(r.amount))).toEqual([-200, 200]);
    await paid().expect(201);
  } finally {
    await app.close();
  }
});
