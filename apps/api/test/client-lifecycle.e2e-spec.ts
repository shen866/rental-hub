import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { LegacyLeaseStage } from '../src/modules/leases/entities/lease.entity';
import { Booking } from '../src/modules/bookings/entities/booking.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  businessToday,
  startOfDay,
  dateKeyOf,
} from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { BillCategory } from '../src/modules/bills/entities/receivable.types';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { createApartmentPair } from './apartment-pair.fixture';
import { activateApartment, createMember } from './helpers';

const base = '/api/v1/staff/';
const today = businessToday();
/** 同名公寓只有甲开放两间可租房。 */
async function setup() {
  const pair = await createApartmentPair();
  const { app, a, db } = pair;
  const api = request(app.getHttpServer());
  await activateApartment(app, a.headers, a.id, today);
  await api
    .post(base + 'apartments/' + a.id + '/rooms/batch')
    .set(a.headers)
    .send({ rooms: [{ roomNo: '101' }, { roomNo: '102' }] })
    .expect(201);
  const rooms = await a.run(() =>
    db.getRepository(Room).find({ order: { roomNo: 'ASC' } }),
  );
  return { ...pair, api, rooms };
}
it('同房带看并发、跟进版本、公寓隔离、实收重试和多周期签约交接', async () => {
  const { app, a, b, api, rooms, db } = await setup();
  try {
    const member = await createMember(app, a.headers, [
      'room:view',
      'lease:view',
    ]);
    const post = (path: string, data: object) =>
      api
        .post(base + path)
        .set(a.headers)
        .send(data);
    const contact = {
      roomId: rooms[0].id,
      contactName: '意向',
      phone: '13800000011',
      note: '朝南',
    };
    const visit = {
      ...contact,
      startsAt: startOfDay(today).add(2, 'day').toISOString(),
    };
    const attempts = await Promise.all([
      post('visits', visit),
      post('visits', visit),
    ]);
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
    await api
      .post(base + 'visits')
      .set(member.headers)
      .send(visit)
      .expect(403);
    const get = async (path: string, headers = a.headers) =>
      (
        await api
          .get(base + path)
          .set(headers)
          .expect(200)
      ).body.data;
    expect((await get('visits', b.headers)).total).toBe(0);
    const [row] = (await get('visits')).items;
    const update = () =>
      api
        .patch(base + 'visits/' + row.id)
        .set(a.headers)
        .send({ ...visit, version: 1, note: '有意向', closed: false });
    await update().expect(200);
    await update().expect(409);
    const booking = {
      visitId: row.id,
      ...contact,
      requestId: randomUUID(),
      depositAmount: 200,
      depositMethod: 'CASH',
      checkInDate: today,
    };
    const id = (await post('bookings', booking).expect(201)).body.data.id;
    expect((await post('bookings', booking).expect(201)).body.data.id).toBe(id);
    expect((await get('visits')).items[0].closedAt).toBeTruthy();
    const lookup = 'bookings?requestId=' + booking.requestId;
    expect((await get(lookup)).items).toMatchObject([{ id }]);
    expect((await get(lookup, b.headers)).total).toBe(0);
    expect(
      (await api.patch(base + 'bookings/' + id + '/close').set(a.headers))
        .status,
    ).toBe(409);
    for (const [i, room] of rooms.entries()) {
      const input = {
        roomId: room.id,
        tenant: { name: '租客', phone: '1390000000' + i },
        rentAmount: 3000,
        roomDepositAmount: 1000,
        rentCycle: i ? 'YEARLY' : 'QUARTERLY',
        startDate: today,
        endDate: startOfDay(today)
          .add(i ? 5 : 6, 'month')
          .format('YYYY-MM-DD'),
        initialWaterReading: 0,
        initialPowerReading: 0,
        waterUnitPrice: 4,
        powerUnitPrice: 1,
      };

      const data = { ...input, bookingId: i ? undefined : id };
      const preview = (await post('leases/initial-rent', data).expect(200)).body
        .data;
      if (!i)
        await post('leases', {
          ...input,
          expectedInitialRent: preview.rent,
        }).expect(409);
      await post('leases', {
        ...data,
        expectedInitialRent: preview.rent + 1,
      }).expect(400);
      expect(
        await a.run(() => db.getRepository(Lease).countBy({ roomId: room.id })),
      ).toBe(0);
      const lease = (
        await post('leases', {
          ...data,
          expectedInitialRent: preview.rent,
        }).expect(201)
      ).body.data;
      const bills = await a.run(() =>
        db
          .getRepository(Bill)
          .findBy({ leaseId: lease.id, category: BillCategory.RENT }),
      );
      expect(bills).toMatchObject([{ totalAmount: preview.rent }]);
      if (i) expect(preview.rent).toBeLessThan(3000);
      else expect(preview.rent).toBe(3000);
      const path = 'leases/' + lease.id + '/move-in';
      await post(path, { note: '两把钥匙' }).expect(201);
      await post(path, { note: '重复' }).expect(409);
      await api
        .post(base + path)
        .set(member.headers)
        .send({ note: '无权' })
        .expect(403);
      expect(await get(path, b.headers)).toEqual([]);
      expect(await get(path)).toMatchObject([{ note: '两把钥匙' }]);
    }
    expect((await get(lookup)).items[0].paymentId).toBeTruthy();
  } finally {
    await app.close();
  }
}, 90000);

it('无定金意向可取消，作废仅适用于未核销的存量草稿或待首款合同', async () => {
  const { app, a, db, api, rooms } = await setup();
  try {
    const old = await a.run(() =>
      db.getRepository(Booking).save({ contactName: '原意向' }),
    );
    await api
      .patch(base + 'bookings/' + old.id + '/close')
      .set(a.headers)
      .expect(200);
    expect(
      (
        await a.run(() =>
          db.getRepository(Booking).findOneByOrFail({ id: old.id }),
        )
      ).closedAt,
    ).toBeTruthy();
    const { body } = await api
      .post(base + 'leases')
      .set(a.headers)
      .send({
        roomId: rooms[0].id,
        tenant: { name: '存量', phone: '13900000111' },
        startDate: today,
        endDate: startOfDay(today).add(1, 'year').format('YYYY-MM-DD'),
        rentCycle: 'MONTHLY',
        rentAmount: 1000,
        initialWaterReading: 0,
        initialPowerReading: 0,
        waterUnitPrice: 4,
        powerUnitPrice: 1,
      })
      .expect(201);
    const id = body.data.id;
    const path = base + 'leases/' + id;
    await api
      .post(path + '/void')
      .set(a.headers)
      .expect(400);
    await a.run(() =>
      db
        .getRepository(Lease)
        .update(id, { legacyStage: LegacyLeaseStage.PENDING_PAYMENT }),
    );
    expect(
      (await api.get(path).set(a.headers).expect(200)).body.data.canVoid,
    ).toBe(true);
    await api
      .post(path + '/void')
      .set(a.headers)
      .expect(201);
    await a.run(async () => {
      expect(
        (await db.getRepository(Lease).findOneByOrFail({ id })).legacyStage,
      ).toBe(LegacyLeaseStage.VOID);
      expect(
        (await db.getRepository(Room).findOneByOrFail({ id: rooms[0].id }))
          .status,
      ).toBe('VACANT');
    });
  } finally {
    await app.close();
  }
});
const live = process.env.E2E_CLIENT_LIFECYCLE === '1' ? it : it.skip;
live(
  '新版招租带看、定金转签、首期收款、交接续约、跨房换约与收付回查',
  async () => {
    const { app, a, b, owner, db } = await setup();
    try {
      const yesterday = startOfDay(today)
        .subtract(1, 'day')
        .format('YYYY-MM-DD');
      await promisify(execFile)(process.execPath, ['test/lifecycle-live.mjs'], {
        cwd: '../client',
        timeout: 90000,
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          CHROMIUM_PATH: process.env.CHROMIUM_PATH,
          TEST_APP_ORIGIN: await app.getUrl(),
          ACCOUNT: owner.account,
          APT: a.id,
          START: yesterday,
          END: startOfDay(today).add(6, 'month').format('YYYY-MM-DD'),
          RENEW: startOfDay(today).add(1, 'year').format('YYYY-MM-DD'),
        },
      });
      await a.run(async () => {
        const leases = await db
          .getRepository(Lease)
          .find({ order: { startDate: 'ASC' } });
        expect(leases).toHaveLength(2);
        const [old, next] = leases;
        expect(next.transferFromLeaseId).toBe(old.id);
        expect(dateKeyOf(next.startDate)).toBe(today);
        expect(
          await db.query(
            'SELECT "terminateDate"::text AS day FROM checkouts WHERE "leaseId"=$1',
            [old.id],
          ),
        ).toMatchObject([{ day: yesterday }]);
        const rooms = await db
          .getRepository(Room)
          .find({ order: { roomNo: 'ASC' } });
        expect(rooms.map((r) => r.status)).toEqual(['VACANT', 'OCCUPIED']);
        const payments = await db.getRepository(Payment).find();
        expect(
          payments
            .filter((p) => p.leaseId === old.id)
            .reduce((sum, p) => sum + Number(p.amount), 0),
        ).toBe(2000);
        expect(
          payments.some((p) => p.leaseId === next.id && p.amount > 0),
        ).toBe(true);
        expect(await db.query('SELECT note FROM lease_move_ins')).toEqual([
          { note: '钥匙两把，表底一致' },
        ]);
      });
      await b.run(async () =>
        expect(await db.getRepository(Lease).count()).toBe(0),
      );
    } finally {
      await app.close();
    }
  },
  110000,
);
