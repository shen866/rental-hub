import { PropertyRoomRecords } from '../src/modules/apartments';
import { LegacyLeaseStage } from '../src/modules/leases/entities/lease.entity';
import { Booking } from '../src/modules/bookings/entities/booking.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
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
it('同手机号带看并发、跟进版本、公寓隔离、实收重试和多周期签约交接', async () => {
  const { app, a, b, api, rooms, db, owner } = await setup();
  try {
    const member = await createMember(app, a.headers, [
      'room:view',
      'lease:view',
    ]);
    const post = (path: string, data: object) =>
      api
        .post(base + path)
        .set(path === 'auth/visits' ? owner.headers : a.headers)
        .send(data);
    const contact = {
      roomId: rooms[0].id,
      contactName: '意向',
      phone: '13800000011',
      note: '朝南',
    };
    const visit = {
      contactName: contact.contactName,
      phone: contact.phone,
      note: contact.note,
      region: '滨江',
      layout: '一室',
      minRent: 1000,
      maxRent: 2500,
      startsAt: startOfDay(today).add(2, 'day').toISOString(),
    };
    await post('auth/visits', { ...visit, minRent: 3000 }).expect(400);
    const attempts = await Promise.all([
      post('auth/visits', visit),
      post('auth/visits', visit),
    ]);
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 409]);
    await api
      .post(base + 'auth/visits')
      .set({ Authorization: 'Bearer ' + member.token })
      .send(visit)
      .expect(403);
    const get = async (
      path: string,
      headers = path === 'auth/visits' ? owner.headers : a.headers,
    ) =>
      (
        await api
          .get(base + path)
          .set(headers)
          .expect(200)
      ).body.data;
    expect(
      (await get('auth/visits', { Authorization: 'Bearer ' + member.token }))
        .total,
    ).toBe(0);
    const [row] = (await get('auth/visits')).items;
    expect(row).toMatchObject(visit);
    const other = await createMember(app, a.headers, [
      'room:view',
      'lease:view',
      'lease:manage',
    ]);
    const otherAccount = { Authorization: 'Bearer ' + other.token };
    expect((await get('auth/visits', otherAccount)).total).toBe(0);
    await api
      .patch(base + 'auth/visits/' + row.id)
      .set(otherAccount)
      .send({ ...visit, version: 1, closed: true })
      .expect(404);
    await api
      .get(base + 'auth/visits')
      .set(b.headers)
      .expect(403);
    expect(row).not.toHaveProperty('roomId');
    const update = () =>
      api
        .patch(base + 'auth/visits/' + row.id)
        .set(owner.headers)
        .send({ ...visit, version: 1, note: '有意向', closed: false });
    const race = await Promise.all([update(), update()]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    const later = {
      ...visit,
      startsAt: startOfDay(today).add(3, 'day').toISOString(),
    };
    const second = await post('auth/visits', later).expect(201);
    expect(second.body.data.success).toBe(true);
    const visits = await get('auth/visits');
    expect(new Set(visits.items.map((v: { id: string }) => v.id)).size).toBe(2);
    expect(visits.total).toBe(2);
    expect(visits.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: row.id,
          note: '有意向',
          startsAt: visit.startsAt,
        }),
        expect.objectContaining({
          id: expect.any(String),
          note: contact.note,
          startsAt: later.startsAt,
        }),
      ]),
    );
    await update().expect(409);
    const booking = {
      visitId: row.id,
      ...contact,
      requestId: randomUUID(),
      depositAmount: 200,
      depositMethod: 'CASH',
      checkInDate: today,
    };
    await api
      .post(base + 'bookings/reserve')
      .set(other.headers)
      .send({
        ...contact,
        visitId: row.id,
        requestId: randomUUID(),
        checkInDate: today,
      })
      .expect(409);
    expect((await get('auth/visits')).items[0].closedAt).toBeNull();
    const created = (await post('bookings', booking).expect(201)).body.data;
    expect(created).not.toHaveProperty('sourceVisitId');
    const id = created.id;
    const otherVisit = visits.items.find(
      (v: { id: string }) => v.id !== row.id,
    );
    await post('bookings', { ...booking, visitId: otherVisit.id }).expect(409);
    await post('bookings', { ...booking, visitId: undefined }).expect(409);
    expect(
      (await get('auth/visits')).items.find(
        (v: { id: string }) => v.id === otherVisit.id,
      ).closedAt,
    ).toBeFalsy();
    expect((await post('bookings', booking).expect(201)).body.data.id).toBe(id);
    expect(
      (await get('auth/visits')).items.find(
        (item: { id: string }) => item.id === row.id,
      ).closedAt,
    ).toBeTruthy();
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

      const data = {
        ...input,
        fees: [{ name: '管理费', amount: 35.25 }],
        bookingId: i ? undefined : id,
      };
      if (!i) {
        await post('leases/initial-rent', {
          ...data,
          roomId: rooms[1].id,
        }).expect(409);
        const defaults = await post('leases/initial-rent', {
          ...data,
          roomDepositAmount: undefined,
        }).expect(200);
        expect(defaults.body.data).toMatchObject({
          roomDepositAmount: 2000,
          bookingCredit: 200,
          netAmount: 4835.25,
        });
      }
      const preview = (await post('leases/initial-rent', data).expect(200)).body
        .data;
      expect(preview).toMatchObject({
        feeAmount: 35.25,
        roomDepositAmount: 1000,
        bookingCredit: i ? 0 : 200,
      });
      expect(preview.netAmount).toBeCloseTo(
        preview.rent + 1035.25 - (i ? 0 : 200),
        2,
      );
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
      const issued = await a.run(() =>
        db.getRepository(Bill).findBy({ leaseId: lease.id }),
      );
      expect(
        issued.reduce(
          (sum, item) => sum + (item.totalAmount ?? 0) - item.paidAmount,
          0,
        ),
      ).toBeCloseTo(preview.netAmount, 2);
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

it('房间资料区分省略、空值和清空，并发改为同号只提交一批资料', async () => {
  const { app, a, b, api, rooms, db } = await setup();
  try {
    const path = (i: number) => base + 'rooms/' + rooms[i].id;
    const edit = (i: number, data: object) =>
      api.patch(path(i)).set(a.headers).send(data);
    const detail = async (i: number) =>
      (await api.get(path(i)).set(a.headers).expect(200)).body.data;
    await api
      .patch(path(0))
      .set(b.headers)
      .send({ roomNo: '不可见' })
      .expect(404);
    await edit(0, { furnishings: ['桌子'] }).expect(200);
    for (const field of ['roomNo', 'status', 'furnishings'])
      await edit(0, { [field]: null }).expect(400);
    await edit(0, { floor: 0 }).expect(200);
    expect(await detail(0)).toMatchObject({ furnishings: ['桌子'], floor: 0 });
    await edit(0, { furnishings: [] }).expect(200);
    expect((await detail(0)).furnishings).toEqual([]);
    const records = app.get(PropertyRoomRecords);
    await expect(
      a.run(() =>
        db.transaction(async (manager) => {
          const locked = await records.lockRoom(manager, rooms[0].id);
          await records.saveManualEdit(
            locked,
            { floor: 7, furnishings: ['床'] },
            manager,
          );
          expect(
            await manager.findOneByOrFail(Room, { id: locked.id }),
          ).toMatchObject({ floor: 7, furnishings: ['床'] });
          throw new Error('模拟后续步骤失败');
        }),
      ),
    ).rejects.toThrow('模拟后续步骤失败');
    expect(await detail(0)).toMatchObject({ floor: 0, furnishings: [] });
    const results = await Promise.all(
      rooms.map((room, i) =>
        edit(i, { roomNo: '103', furnishings: [room.roomNo] }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    for (const [i, result] of results.entries()) {
      const won = result.status === 200;
      expect(await detail(i)).toMatchObject({
        roomNo: won ? '103' : rooms[i].roomNo,
        furnishings: won ? [rooms[i].roomNo] : [],
      });
    }
  } finally {
    await app.close();
  }
});

it('档案姓名电话均可选，带看原号码仅核对来源，手机号可补填和清空', async () => {
  const { app, a, api, rooms, owner: account } = await setup();
  try {
    const post = (path: string, data: object) =>
      api
        .post(base + path)
        .set(path === 'auth/visits' ? account.headers : a.headers)
        .send(data);
    const get = async (path: string) =>
      (
        await api
          .get(base + path)
          .set(path === 'auth/visits' ? account.headers : a.headers)
          .expect(200)
      ).body.data;
    const blankOwner = (await post('landlords', { name: '  ' }).expect(201))
      .body.data;
    expect(blankOwner).toMatchObject({ name: null, phone: null });
    await post('landlords', { name: '甲', phone: '123' }).expect(400);
    const owner = (await post('landlords', { name: '甲' }).expect(201)).body
      .data;
    await post('landlords', { name: '乙', phone: '' }).expect(201);
    const roomId = rooms[0].id;
    const phone = '13900000008';
    await post('auth/visits', {
      contactName: '意向',
      phone,
      note: '',
      startsAt: startOfDay(today).add(2, 'day').toISOString(),
    }).expect(201);
    const visitId = (await get('auth/visits')).items[0].id;
    const input = {
      roomId,
      visitId,
      visitPhone: phone,
      rentAmount: 3000,
      roomDepositAmount: 1000,
      rentCycle: 'MONTHLY',
      startDate: today,
      endDate: startOfDay(today).add(6, 'month').format('YYYY-MM-DD'),
      initialWaterReading: 0,
      initialPowerReading: 0,
      waterUnitPrice: 4,
      powerUnitPrice: 1,
    };
    await post('leases/initial-rent', {
      ...input,
      tenant: { name: null, phone: null },
    }).expect(200);
    await post('leases', {
      ...input,
      tenant: { name: '租客', phone: '123' },
    }).expect(400);
    await post('leases', { ...input, visitPhone: '13900000009' }).expect(409);
    const lease = (await post('leases', input).expect(201)).body.data;
    expect((await get('auth/visits')).items[0].closedAt).toBeTruthy();
    const tenant = (await get('leases/' + lease.id)).tenant;
    expect(tenant).toMatchObject({ name: null, phone: null });
    for (const path of ['landlords/' + owner.id, 'tenants/' + tenant.id]) {
      const patch = (data: object) =>
        api
          .patch(base + path)
          .set(a.headers)
          .send(data);
      expect((await get(path)).phone).toBeNull();
      await patch({ name: null }).expect(200);
      await patch({ name: '  ' }).expect(200);
      expect((await get(path)).name).toBeNull();
      await patch({ phone }).expect(200);
      expect((await get(path)).phone).toBe(phone);
      await patch({ name: '补填' }).expect(200);
      expect((await get(path)).phone).toBe(phone);
      await patch({ phone: null }).expect(200);
      expect((await get(path)).phone).toBeNull();
    }
    expect((await get('tenants/' + tenant.id)).profileStatus).toBe('COMPLETE');
  } finally {
    await app.close();
  }
});

it('拿房合同不选房东时独立建档并可接管', async () => {
  const { app, a, b } = await createApartmentPair();
  try {
    const api = request(app.getHttpServer());
    const ids = new Set<string>();
    for (const apt of [a, b]) {
      const result = await api
        .post(base + 'master-leases')
        .set(apt.headers)
        .send({
          apartmentId: apt.id,
          startDate: today,
          endDate: startOfDay(today).add(1, 'year').format('YYYY-MM-DD'),
          rentAmount: 3000,
          rentCycle: 'MONTHLY',
          confirmTakeover: true,
        })
        .expect(201);
      const contract = result.body.data;
      expect(contract.landlord).toMatchObject({ name: null, phone: null });
      expect(contract.takenOverAt).toBeTruthy();
      ids.add(contract.landlord.id);
    }
    expect(ids.size).toBe(2);
  } finally {
    await app.close();
  }
});
