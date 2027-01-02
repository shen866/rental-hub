import * as businessDates from '../src/common/utils/date.util';
import {
  activateApartment,
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
  switchToNewApartment,
} from './helpers';
import { migrationDatabase } from './postgres.setup';
import { LeaseContractLifecycle1797379200000 } from '../src/database/migrations/1797379200000-LeaseContractLifecycle';
import { LeaseContinuationService } from '../src/modules/accounting/lease-continuation.module';
import { LeaseLifecycleService } from '../src/modules/leases';
import { WorkOrdersService } from '../src/modules/work-orders';
import { BookingsService } from '../src/modules/bookings';
import { BillingEngineService, PaymentsService } from '../src/modules/bills';
import { Checkout } from '../src/modules/inspections/entities/checkout.entity';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  businessToday,
  businessDateStart,
  startOfDay,
} from '../src/common/utils/date.util';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { Apartment } from '../src/modules/apartments/entities/apartment.entity';
import { Booking } from '../src/modules/bookings/entities/booking.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { LedgerService } from '../src/modules/ledger/ledger.service';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Deposit } from '../src/modules/deposit-accounts/entities/deposit.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';

describe('出租、装修范围与原合同续约 (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let headers: Record<string, string>;
  let userId: string;
  const today = startOfDay(businessDateStart());
  const key = (offset: number) => today.add(offset, 'day').format('YYYY-MM-DD');

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    const user = await createUser(app, 'owner');
    headers = user.headers;
    userId = user.userId;
  });
  afterAll(async () => {
    await app.close();
  });

  it('公寓编辑保存水电单价，经营会话不能枚举公寓', async () => {
    enterFixture(app, headers);
    const req = request(app.getHttpServer());
    const path = '/api/v1/staff/apartments';
    const prefix = '搜索-' + randomUUID();
    const id = await switchToNewApartment(
      app,
      headers,
      prefix + ' 00',
      '云栖路 18 号',
    );
    await req
      .patch(`${path}/${id}`)
      .set(headers)
      .send({
        defaultWaterUnitPrice: null,
        defaultPowerUnitPrice: 1.5,
      })
      .expect(200);
    expect(
      await dataSource.getRepository(Apartment).findOneByOrFail({ id }),
    ).toMatchObject({
      defaultWaterUnitPrice: null,
      defaultPowerUnitPrice: 1.5,
    });
    await req.get(path).set(headers).expect(404);
    await req
      .get(path + '/options/search')
      .set(headers)
      .expect(404);
  });

  /** 每个用例创建独立房源、两间房和租客，使用真实签约与工单端点。 */
  async function fixture() {
    const req = request(app.getHttpServer());
    const apartmentId = await switchToNewApartment(app, headers);
    await activateApartment(app, headers, apartmentId);
    await req
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: '101' }, { roomNo: '102' }] })
      .expect(201);
    const rooms = await dataSource
      .getRepository(Room)
      .find({ where: { apartmentId }, order: { roomNo: 'ASC' } });
    const lease = {
      roomId: rooms[0].id,
      tenant: { name: '租客', phone: nextPhone() },
      startDate: key(0),
      endDate: key(30),
      rentAmount: 1000,
      rentCycle: 'MONTHLY',
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      roomDepositAmount: 1000,
      initialWaterReading: 0,
      initialPowerReading: 0,
    };
    return { req, apartmentId, rooms, lease };
  }

  const statePath = '/api/v1/staff/rooms/states';

  it('统一房态按日读取，历史缺口不推断，越权和越界不返回数据', async () => {
    enterFixture(app, headers);
    const other = await fixture();
    const f = await fixture();
    const roomId = f.rooms[0].id;
    const read = (query: object, auth = headers) =>
      f.req.get(statePath).set(auth).query(query);
    await read({ from: '2026-02-30' }).expect(400);
    await read({ from: '0000-01-01' }).expect(400);
    for (const path of ['/api/v1/staff/rooms', '/api/v1/staff/rooms/options']) {
      const result = await f.req
        .get(path)
        .set(headers)
        .query({ availableFrom: key(0), availableTo: key(3650) })
        .expect(200);
      expect(result.body.data.total).toBe(0);
    }
    const range = (
      await read({ roomId, pageSize: 1, from: key(-61), to: key(0) }).expect(
        200,
      )
    ).body.data;
    expect(range.items).toHaveLength(1);
    expect(range.items[0].days).toHaveLength(62);
    expect(range.items[0].days[0].day).toBe(key(-61));
    expect(range.items[0].days[61].day).toBe(key(0));
    await read({ from: key(1), to: key(0) }).expect(400);
    await read({ from: key(0), to: key(62) }).expect(400);
    await read({ to: key(60), pageSize: 1000 }).expect(400);
    const denied = await createMember(app, headers, ['bill:view']);
    await read({}, denied.headers).expect(403);
    expect(
      (await read({ roomId: other.rooms[0].id }).expect(200)).body.data,
    ).toMatchObject({ total: 0, items: [] });
    expect(
      (await read({ pageSize: 1, page: 2 }).expect(200)).body.data,
    ).toMatchObject({ total: 2, items: [{ roomNo: '102' }] });
    await dataSource.query(
      `INSERT INTO room_operating_history ("roomId",since,status,"handoverOn")
      VALUES ($1,$2,'PENDING_MOVE_IN',$3),($1,$4,'VACANT',NULL)`,
      [roomId, key(-4), key(-3), key(-1)],
    );
    const page = (await read({ roomId, from: key(-5), to: key(1) }).expect(200))
      .body.data;
    expect(page.businessDay).toBe(key(0));
    expect(page.items[0].days).toMatchObject([
      { source: 'MISSING', occupancy: 'UNKNOWN', signing: 'UNKNOWN' },
      {
        source: 'HISTORY',
        occupancy: 'OCCUPIED',
        fulfillment: 'PENDING_MOVE_IN',
      },
      { source: 'HISTORY', occupancy: 'OCCUPIED', fulfillment: 'ONGOING' },
      {
        source: 'HISTORY',
        occupancy: 'OCCUPIED',
        booking: 'UNKNOWN',
        maintenance: 'UNKNOWN',
      },
      { source: 'HISTORY', occupancy: 'VACANT' },
      {
        source: 'CURRENT',
        operation: 'OPERATING',
        occupancy: 'VACANT',
        signing: 'DIRECT',
      },
      { source: 'PROJECTED', signing: 'DIRECT' },
    ]);
    expect(
      (await read({ roomId, from: key(-2) }).expect(200)).body.data.items[0]
        .days[0].occupancy,
    ).toBe('OCCUPIED');
  });

  it('统一房态区分起租、到期及维修限制，房源岗位不返回租约标识和日期', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const roomId = f.rooms[0].id;
    const sign = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...f.lease, startDate: key(1) })
      .expect(201);
    const leaseId = sign.body.data.id;
    const read = async (auth = headers) =>
      (
        await f.req
          .get(statePath)
          .set(auth)
          .query({ roomId, to: key(31) })
          .expect(200)
      ).body.data.items[0].days;
    const days = await read();
    expect(days[0]).toMatchObject({
      leaseId,
      fulfillment: 'PENDING_MOVE_IN',
      occupancy: 'OCCUPIED',
      expiry: 'EXPIRING',
      plan: 'NONE',
      signing: 'BLOCKED',
    });
    expect(days[1].fulfillment).toBe('ONGOING');
    expect(days[30].expiry).toBe('EXPIRING');
    expect(days[31]).toMatchObject({
      expiry: 'EXPIRED',
      occupancy: 'OCCUPIED',
      signing: 'BLOCKED',
    });
    for (const path of ['/api/v1/staff/rooms', '/api/v1/staff/rooms/options']) {
      const result = await f.req
        .get(path)
        .set(headers)
        .query({ availableFrom: key(0) })
        .expect(200);
      expect(result.body.data.total).toBe(1);
      expect(result.body.data.items[0].roomNo).toBe('102');
    }
    const viewer = await createMember(app, headers, ['room:view']);
    const limited = (await read(viewer.headers))[0];
    for (const key of ['leaseId', 'expiry', 'endDate', 'planDate'])
      expect(limited).not.toHaveProperty(key);
    await createRenovation(f);
    expect((await read())[5]).toMatchObject({
      maintenance: 'BLOCKING',
      occupancy: 'OCCUPIED',
    });
  });

  it('统一房态中签约、定金预订和换入竞争同一空房只有一个成功', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const leaseId = (
      await f.req
        .post('/api/v1/staff/leases')
        .set(headers)
        .send(f.lease)
        .expect(201)
    ).body.data.id;
    const roomId = f.rooms[1].id;
    const post = (path: string, dto: object) =>
      f.req
        .post('/api/v1/staff/' + path)
        .set(headers)
        .send(dto);
    const results = await Promise.all([
      post('leases', {
        ...f.lease,
        roomId,
        tenant: { name: '另一位租客', phone: nextPhone() },
      }),
      post('bookings', {
        roomId,
        requestId: randomUUID(),
        contactName: '预订',
        phone: nextPhone(),
        checkInDate: key(1),
        depositAmount: 500,
        depositMethod: 'WECHAT',
      }),
      post('leases/' + leaseId + '/transfer-plan', {
        targetRoomId: roomId,
        handoverDate: key(1),
      }),
    ]);
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.every((s) => [201, 400, 409].includes(s))).toBe(true);
    const day = (
      await f.req.get(statePath).set(headers).query({ roomId }).expect(200)
    ).body.data.items[0].days[0];
    expect(day).toMatchObject(
      [
        {
          occupancy: 'OCCUPIED',
          booking: 'NONE',
          plan: 'NONE',
          signing: 'BLOCKED',
        },
        {
          occupancy: 'VACANT',
          booking: 'RESERVED',
          plan: 'NONE',
          signing: 'BOOKING_ONLY',
        },
        {
          occupancy: 'VACANT',
          booking: 'NONE',
          plan: 'TRANSFER_IN',
          signing: 'BLOCKED',
        },
      ][statuses.indexOf(201)],
    );
    const [counts] = await dataSource.query(
      `SELECT
      (SELECT count(*) FROM leases WHERE "roomId"=$1 AND "occupiesRoom" AND "deletedAt" IS NULL)+
      (SELECT count(*) FROM bookings WHERE "roomId"=$1 AND "closedAt" IS NULL)+
      (SELECT count(*) FROM lease_transfer_plans WHERE "targetRoomId"=$1) AS winners`,
      [roomId],
    );
    expect(Number(counts.winners)).toBe(1);
    const signed = statuses[0] === 201;
    const reserved = statuses[1] === 201;
    const leases = await dataSource.getRepository(Lease).find();
    expect(leases).toHaveLength(signed ? 2 : 1);
    expect(await dataSource.getRepository(Tenant).count()).toBe(leases.length);
    const bills = await dataSource.getRepository(Bill).find();
    expect(new Set(bills.map((b) => b.leaseId))).toEqual(
      new Set(leases.map((l) => l.id)),
    );
    expect(await dataSource.getRepository(Payment).count()).toBe(0);
    expect(await dataSource.getRepository(Booking).find()).toMatchObject(
      reserved
        ? [{ roomId, depositAmount: 500, refundedAt: null, paymentId: null }]
        : [],
    );
    expect(
      await dataSource.query('SELECT "targetRoomId" FROM lease_transfer_plans'),
    ).toEqual(statuses[2] === 201 ? [{ targetRoomId: roomId }] : []);
  });

  it('当前公寓新增单间并整批定价，拒绝重复、越权和跨公寓房间', async () => {
    enterFixture(app, headers);
    const other = await fixture();
    const { req, apartmentId, rooms } = await fixture();
    const path = '/api/v1/staff/apartments/' + apartmentId + '/rooms';
    const operator = await createMember(app, headers, 'operator');
    const single = { roomNo: ' A-301 ' };
    await req.post(path).set(operator.headers).send(single).expect(403);
    const added = await req.post(path).set(headers).send(single).expect(201);
    expect(added.body.data.roomNo).toBe('A-301');
    await req.post(path).set(headers).send(single).expect(409);
    const price = (...ids: string[]) => ({
      rooms: ids.map((id) => ({ id, targetRent: 1899.5 })),
    });
    const patch = (...ids: string[]) =>
      req
        .patch(path + '/rents')
        .set(headers)
        .send(price(...ids));
    const first = rooms[0].id;
    await req
      .patch(path + '/rents')
      .set(operator.headers)
      .send(price(first))
      .expect(403);
    await patch(first, first).expect(400);
    await patch(first, other.rooms[0].id).expect(404);
    const rent = async (id: string) =>
      (await dataSource.getRepository(Room).findOneByOrFail({ id })).targetRent;
    expect(await rent(first)).toBeNull();
    await patch(first, added.body.data.id).expect(200);
    expect(await rent(first)).toBe(1899.5);
    expect(await rent(added.body.data.id)).toBe(1899.5);
    expect(await rent(rooms[1].id)).toBeNull();
    expect(
      await dataSource.getRepository(Room).findOneBy({ id: other.rooms[0].id }),
    ).toBeNull();
  });

  it('并发新增同号单间只创建一次，整批调价不改已签租约和账单', async () => {
    enterFixture(app, headers);
    const { req, apartmentId, lease, rooms } = await fixture();
    const path = '/api/v1/staff/apartments/' + apartmentId + '/rooms';
    const create = () => req.post(path).set(headers).send({ roomNo: '301' });
    const results = await Promise.all([create(), create()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await dataSource.manager.countBy(Room, { apartmentId })).toBe(3);
    const signed = await req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(lease)
      .expect(201);
    const leaseId = signed.body.data.id as string;
    await req
      .patch(path + '/rents')
      .set(headers)
      .send({ rooms: rooms.map(({ id }) => ({ id, targetRent: 2000 })) })
      .expect(200);
    expect(
      await dataSource.manager.findOneByOrFail(Lease, { id: leaseId }),
    ).toMatchObject({ rentAmount: 1000 });
    expect(
      await dataSource.manager.findBy(Bill, { leaseId, name: '房租' }),
    ).toMatchObject([{ totalAmount: 1000 }]);
  });

  it('同房并发签约只有一份租约，失败方不留下租客和房租', async () => {
    enterFixture(app, headers);
    const { req, lease } = await fixture();
    const phones = [lease.tenant.phone, nextPhone()];
    const responses = await Promise.all(
      phones.map((phone) =>
        req
          .post('/api/v1/staff/leases')
          .set(headers)
          .send({ ...lease, tenant: { ...lease.tenant, phone } }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = responses.findIndex((r) => r.status === 201);
    const id = responses[winner].body.data.id as string;
    const db = dataSource.manager;
    const tenant = await db.findOneByOrFail(Tenant, { phone: phones[winner] });
    expect(await db.countBy(Tenant, { phone: phones[1 - winner] })).toBe(0);
    expect(await db.findBy(Lease, { roomId: lease.roomId })).toMatchObject([
      { id, tenantId: tenant.id },
    ]);
    expect(await db.findOneByOrFail(Room, { id: lease.roomId })).toMatchObject({
      status: RoomStatus.OCCUPIED,
    });
    expect(await db.findBy(Bill, { leaseId: id, name: '房租' })).toMatchObject([
      { totalAmount: 1000 },
    ]);
  });

  /** 创建执行中的装修工单，默认影响出租直至验收完成。 */
  async function createRenovation(
    f: Awaited<ReturnType<typeof fixture>>,
    _from = 0,
    to = 3,
    affectsRental = true,
  ) {
    const result = await f.req
      .post('/api/v1/staff/work-orders')
      .set(headers)
      .send({
        apartmentId: f.apartmentId,
        roomIds: [f.rooms[0].id],
        type: 'RENOVATION',
        description: '101 装修',
        affectsRental,
        expectedCompletionAt: `${key(to)}T23:59:00.000Z`,
      })
      .expect(201);
    return result.body.data.id as string;
  }

  async function availableRooms(
    f: Awaited<ReturnType<typeof fixture>>,
    from: number,
    to: number,
  ) {
    const result = await f.req
      .get('/api/v1/staff/rooms/options')
      .set(headers)
      .query({
        apartmentId: f.apartmentId,
        status: 'VACANT',
        availableFrom: key(from),
        availableTo: key(to),
      })
      .expect(200);
    return (result.body.data.items as Array<{ id: string }>).map(
      (room) => room.id,
    );
  }

  it('旧工单表、遗留字段和旧状态枚举已清理', async () => {
    enterFixture(app, headers);
    const legacyTables = await dataSource.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name IN ('work_orders', 'renovations')
    `);
    const legacyColumns = await dataSource.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'maintenance_work_orders'
        AND column_name IN ('costBearer', 'billId', 'expenseId', 'startDate', 'endDate')
    `);
    const statuses = await dataSource.query(`
      SELECT enumlabel FROM pg_enum
      JOIN pg_type ON pg_type.oid = pg_enum.enumtypid
      WHERE typname = 'maintenance_work_orders_status_enum'
      ORDER BY enumsortorder
    `);
    expect(legacyTables).toEqual([]);
    expect(legacyColumns).toEqual([]);
    expect(statuses).toEqual([
      { enumlabel: 'IN_PROGRESS' },
      { enumlabel: 'PENDING_ACCEPTANCE' },
      { enumlabel: 'COMPLETED' },
    ]);
  });

  it('新签取公寓默认水电单价，合同可以单独约定，清除标准不修改已签合同', async () => {
    enterFixture(app, headers);
    const { req, apartmentId, rooms, lease } = await fixture();
    const path = `/api/v1/staff/apartments/${apartmentId}`;
    const rates = { defaultWaterUnitPrice: 4.65, defaultPowerUnitPrice: 1.1 };
    await req
      .patch(path)
      .set(headers)
      .send({ defaultWaterUnitPrice: 0 })
      .expect(400);
    await req.patch(path).set(headers).send(rates).expect(200);
    const room = await req
      .get(`/api/v1/staff/rooms/${rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data.apartment).toMatchObject(rates);
    const signed = await req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...lease, endDate: key(100) })
      .expect(201);
    await req
      .patch(path)
      .set(headers)
      .send({ defaultWaterUnitPrice: null })
      .expect(200);
    const apartment = await req.get(path).set(headers).expect(200);
    expect(apartment.body.data).toMatchObject({
      defaultWaterUnitPrice: null,
      defaultPowerUnitPrice: 1.1,
    });
    const contract = await req
      .get(`/api/v1/staff/leases/${signed.body.data.id}`)
      .set(headers)
      .expect(200);
    expect(contract.body.data).toMatchObject({
      waterUnitPrice: lease.waterUnitPrice,
      powerUnitPrice: lease.powerUnitPrice,
    });

    const defaults = room.body.data.apartment;
    await req.patch(path).set(headers).send(rates).expect(200);
    const standard = await req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({
        ...lease,
        endDate: key(100),
        roomId: rooms[1].id,
        tenant: { name: '标准价', phone: nextPhone() },
        waterUnitPrice: defaults.defaultWaterUnitPrice,
        powerUnitPrice: defaults.defaultPowerUnitPrice,
      })
      .expect(201);
    await req
      .patch(path)
      .set(headers)
      .send({ defaultWaterUnitPrice: null, defaultPowerUnitPrice: null })
      .expect(200);
    const horizon = today.add(1, 'month');
    for (const [index, contract] of [signed, standard].entries()) {
      const leaseId = contract.body.data.id;
      await app
        .get(BillingEngineService)
        .billUpTo(leaseId, { horizon: horizon.toDate() });
      await req
        .post('/api/v1/staff/meter-readings')
        .set(headers)
        .send({
          leaseId,
          roomId: rooms[index].id,
          month: horizon.format('YYYY-MM'),
          waterValue: 10,
          powerValue: 10,
        })
        .expect(201);
      const bills = await dataSource.getRepository(Bill).findBy({ leaseId });
      expect(
        bills
          .filter((b) => b.meterType)
          .map((b) => [b.meterType, b.totalAmount])
          .sort(),
      ).toEqual([
        ['POWER', index ? 11 : 8],
        ['WATER', index ? 46.5 : 40],
      ]);
    }
  });
  it('房间接口以数量保存户型，区分零和未知并校验整数', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const batchPath = `/api/v1/staff/apartments/${f.apartmentId}/rooms/batch`;
    await f.req
      .post(batchPath)
      .set(headers)
      .send({ rooms: [{ roomNo: '103', bedroomCount: -1 }] })
      .expect(400);
    await f.req
      .post(batchPath)
      .set(headers)
      .send({
        rooms: [{ roomNo: '103' }, { roomNo: '104', bedroomCount: 1.5 }],
      })
      .expect(400);
    expect(
      await dataSource
        .getRepository(Room)
        .countBy({ apartmentId: f.apartmentId }),
    ).toBe(2);
    const { body } = await f.req
      .post(batchPath)
      .set(headers)
      .send({
        rooms: [
          {
            roomNo: '103',
            bedroomCount: 2,
            livingRoomCount: 1,
            bathroomCount: 0,
          },
        ],
      })
      .expect(201);
    const [room] = body.data as Room[];
    expect(room).toMatchObject({
      bedroomCount: 2,
      livingRoomCount: 1,
      bathroomCount: 0,
    });
    expect(room.layout).toBeNull();

    const roomPath = `/api/v1/staff/rooms/${room.id}`;
    await f.req
      .patch(roomPath)
      .set(headers)
      .send({ bathroomCount: 1.5 })
      .expect(400);
    await f.req
      .patch(roomPath)
      .set(headers)
      .send({ bathroomCount: null, layout: '两室一厅', direction: '南' })
      .expect(200);
    const detail = await f.req.get(roomPath).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({
      bedroomCount: 2,
      livingRoomCount: 1,
      bathroomCount: null,
      layout: '两室一厅',
      direction: '南',
    });
  });

  it('同一房间可更正和清空楼层', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const created = await f.req
      .post(`/api/v1/staff/apartments/${f.apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: '103', floor: 1 }] })
      .expect(201);
    const [room] = created.body.data as Room[];
    expect(room.floor).toBe(1);

    const roomPath = `/api/v1/staff/rooms/${room.id}`;
    for (const floor of [2, null]) {
      await f.req.patch(roomPath).set(headers).send({ floor }).expect(200);
      const detail = await f.req.get(roomPath).set(headers).expect(200);
      expect(detail.body.data).toMatchObject({ id: room.id, floor });
    }
    await f.req.patch(roomPath).set(headers).send({ area: 20 }).expect(200);
    const detail = await f.req.get(roomPath).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({ floor: null, area: 20 });
  });

  it('数据库时间点按 UTC 还原，上海跨日不改变合同日历日', async () => {
    for (const db of [dataSource, await migrationDatabase()]) {
      const [row] = await db.query(
        `SELECT current_setting('TimeZone') AS zone,
          timestamp '2026-12-25 16:08:15.123456' AS recorded,
          timestamptz '2026-12-26 00:08:15.123456+08' AS paid,
          date '2026-12-26' AS day`,
      );
      expect(row.recorded.toISOString()).toBe('2026-12-25T16:08:15.123Z');
      expect(row.paid).toEqual(row.recorded);
      expect(businessToday(row.recorded)).toBe('2026-12-26');
      expect([
        row.day.getFullYear(),
        row.day.getMonth(),
        row.day.getDate(),
      ]).toEqual([2026, 11, 26]);
      expect(row.zone).toBe('UTC');
    }
  });

  it('维修补记在同一事务确认应付及可选付款，拒绝越权、跨栋和并发重报', async () => {
    enterFixture(app, headers);
    const other = await fixture();
    const f = await fixture();
    const operator = await createMember(app, headers, 'operator');
    const input = {
      apartmentId: f.apartmentId,
      requestId: randomUUID(),
      roomIds: [f.rooms[0].id],
      description: '更换龙头',
      cost: 35,
      method: 'WECHAT',
    };
    const post = (changes = {}, auth = headers) =>
      f.req
        .post('/api/v1/staff/work-orders/repairs')
        .set(auth)
        .send({ ...input, ...changes });
    await post({}, operator.headers).expect(403);
    await post({ roomIds: [other.rooms[0].id] }).expect(400);
    await post({ cost: 0 }).expect(400);
    const results = await Promise.all([post(), post()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    await post({ cost: 50 }).expect(409);
    const read = () =>
      dataSource.query(
        `SELECT w.status,e."totalAmount"::int AS cost,e."paidAmount"::int AS paid,d.method
       FROM maintenance_work_orders w LEFT JOIN expenses e ON e."sourceWorkOrderId"=w.id
       LEFT JOIN disbursements d ON d."expenseId"=e.id WHERE w."apartmentId"=$1 ORDER BY w."createdAt"`,
        [f.apartmentId],
      );
    await post({ requestId: randomUUID(), method: undefined }).expect(201);
    await post({ requestId: randomUUID(), method: undefined, cost: 0 }).expect(
      201,
    );
    expect(await read()).toEqual([
      { status: 'COMPLETED', cost: 35, paid: 35, method: 'WECHAT' },
      { status: 'COMPLETED', cost: 35, paid: 0, method: null },
      { status: 'COMPLETED', cost: null, paid: null, method: null },
    ]);
  });

  it('维修补记按原单在月报核实账期和现金，合伙人只能按授权查看依据', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const manager = await createMember(app, headers, [
      'work_order:view',
      'work_order:manage',
      'work_order:accept',
    ]);
    const partner = await createMember(app, headers, 'partner_e');
    const basic = await createMember(app, headers, 'partner');
    const base = '/api/v1/staff/';
    const get = (path: string, auth = headers) =>
      f.req.get(base + path).set(auth);
    const journal = async (auth = headers) =>
      (
        await get('ledger/journal', auth)
          .query({ period: key(0).slice(0, 7) })
          .expect(200)
      ).body.data;
    const before = (await journal()).totals;
    const requestId = randomUUID();
    const post = (auth: typeof headers, method?: string) =>
      f.req
        .post(base + 'work-orders/repairs')
        .set(auth)
        .send({
          requestId,
          apartmentId: f.apartmentId,
          description: '不公开的维修备注',
          roomIds: [f.rooms[0].id],
          cost: 35.25,
          method,
        });
    await post(partner.headers).expect(403);
    await post(manager.headers, 'WECHAT').expect(403);
    expect((await journal()).totals).toEqual(before);
    const order = (await post(manager.headers).expect(201)).body.data;
    const expense = 'expenses/' + order.expenseId;
    const evidence = 'ledger/evidence/expense/' + order.expenseId;
    await post(headers, 'CASH').expect(409);
    const unpaid = (await journal()).totals;
    expect(unpaid.payable - before.payable).toBeCloseTo(35.25);
    expect(unpaid.grossProfit - before.grossProfit).toBeCloseTo(-35.25);
    expect(unpaid.paid).toEqual(before.paid);
    await get(expense, partner.headers).expect(403);
    await get(evidence, basic.headers).expect(403);
    const payment = {
      requestId: randomUUID(),
      amount: 35.25,
      method: 'WECHAT',
    };
    const pay = (auth: typeof headers) =>
      f.req
        .post(base + expense + '/pay')
        .set(auth)
        .send(payment);
    await pay(partner.headers).expect(403);
    await pay(headers).expect(201);
    const bill = (await get(expense).expect(200)).body.data;
    expect(
      await dataSource.query(
        'SELECT "sourceWorkOrderId" FROM expenses WHERE id=$1',
        [order.expenseId],
      ),
    ).toEqual([{ sourceWorkOrderId: order.id }]);
    expect(bill).not.toHaveProperty('sourceWorkOrderId');
    expect(bill).toMatchObject({
      fromWorkOrder: true,
      paidAmount: 35.25,
      totalAmount: 35.25,
      status: 'PAID',
    });
    expect(bill.disbursements).toHaveLength(1);
    const report = await journal(partner.headers);
    expect(report.totals.paid - before.paid).toBeCloseTo(35.25);
    expect(report.totals.payable).toEqual(unpaid.payable);
    expect(report.totals.grossProfit).toEqual(unpaid.grossProfit);
    const linked = (row: { evidenceId?: string }) =>
      row.evidenceId === order.expenseId;
    expect(report.accruals.filter(linked)).toMatchObject([
      { category: '账期应付', amount: 35.25 },
    ]);
    expect(report.entries.filter(linked)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: '到期应付', amount: 35.25 }),
        expect.objectContaining({ category: '经营实付', amount: 35.25 }),
      ]),
    );
    expect(report.entries.filter(linked)).toHaveLength(2);
    expect(JSON.stringify(await journal(basic.headers))).not.toContain(
      order.expenseId,
    );
    const detail = await get(evidence, partner.headers).expect(200);
    expect(detail.body.data.label).toBe('维修支出 101');
    expect(detail.text).toContain('累计实付 ¥35.25');
    expect(detail.text).not.toContain('不公开的维修备注');
  });

  it('统一工单支持多房间、筛选和相同的执行验收流程', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const url = '/api/v1/staff/work-orders';
    const roomIds = f.rooms.map(({ id }) => id);
    const created = await f.req
      .post(url)
      .set(headers)
      .send({
        type: 'REPAIR',
        description: '两间房修门',
        apartmentId: f.apartmentId,
        roomIds,
        affectsRental: false,
        expectedCompletionAt: `${key(3)}T23:59:00.000Z`,
      })
      .expect(201);
    const id = created.body.data.id as string;
    const [stored] = await dataSource.query(
      `SELECT "createdAt" AT TIME ZONE 'UTC' AS instant
       FROM maintenance_work_orders WHERE id=$1`,
      [id],
    );
    expect(created.body.data).toMatchObject({
      createdAt: stored.instant.toISOString(),
      updatedAt: stored.instant.toISOString(),
      expectedCompletionAt: `${key(3)}T23:59:00.000Z`,
      status: 'IN_PROGRESS',
      assigneeId: userId,
      affectsRental: false,
    });
    expect(await availableRooms(f, 0, 3)).toEqual(roomIds);

    const firstPage = await f.req
      .get(url)
      .set(headers)
      .query({ apartmentId: f.apartmentId, pageSize: 1 })
      .expect(200);
    expect(firstPage.body.data.total).toBe(1);
    expect(firstPage.body.data.items).toMatchObject([
      { id, rooms: f.rooms.map(({ id, roomNo }) => ({ id, roomNo })) },
    ]);
    const beyond = await f.req
      .get(url)
      .set(headers)
      .query({ apartmentId: f.apartmentId, page: 2, pageSize: 1 })
      .expect(200);
    expect(beyond.body.data).toMatchObject({ items: [], total: 1 });
    const filtered = await f.req
      .get(url)
      .set(headers)
      .query({ type: 'REPAIR', roomId: roomIds[1], scope: 'OPEN' })
      .expect(200);
    expect(filtered.body.data).toMatchObject({
      total: 1,
      items: [
        {
          id,
          status: 'IN_PROGRESS',
          rooms: f.rooms.map(({ id, roomNo }) => ({ id, roomNo })),
        },
      ],
    });

    const completed = await f.req
      .post(`${url}/${id}/complete`)
      .set(headers)
      .send({ cost: 20 })
      .expect(201);
    expect(completed.body.data).toMatchObject({
      status: 'PENDING_ACCEPTANCE',
      cost: 20,
      expenseId: null,
    });
    const orders = app.get(WorkOrdersService);
    const finish = jest
      .spyOn(orders, 'finishAcceptance')
      .mockRejectedValueOnce(new Error('测试验收失败'));
    try {
      await f.req.post(`${url}/${id}/accept`).set(headers).expect(500);
    } finally {
      finish.mockRestore();
    }
    const expenses = () =>
      dataSource.query<Array<{ id: string }>>(
        'SELECT id FROM expenses WHERE "sourceWorkOrderId"=$1',
        [id],
      );
    expect(await expenses()).toEqual([]);
    const attempts = await Promise.all(
      [1, 2].map(() => f.req.post(`${url}/${id}/accept`).set(headers)),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 400]);
    const accepted = attempts.find((r) => r.status === 201)!;
    expect(await expenses()).toEqual([{ id: accepted.body.data.expenseId }]);
    const finished = await f.req
      .get(url)
      .set(headers)
      .query({ status: 'COMPLETED' })
      .expect(200);
    expect(finished.body.data.items[0]).toMatchObject({
      id,
      status: 'COMPLETED',
      acceptedById: userId,
      expenseId: expect.any(String),
    });
  });

  it('影响出租只限制所选房间，验收完成后释放限制', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const id = await createRenovation(f);
    const apartment = await f.req
      .get(`/api/v1/staff/apartments/${f.apartmentId}`)
      .set(headers)
      .expect(200);
    expect(apartment.body.data).toMatchObject({
      status: 'OPERATING',
      isRenovating: true,
    });
    expect(await availableRooms(f, 0, 30)).toEqual([f.rooms[1].id]);
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(409);
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...f.lease, roomId: f.rooms[1].id })
      .expect(201);
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/complete`)
      .set(headers)
      .send({ cost: 0 })
      .expect(201);
    expect(await availableRooms(f, 0, 30)).toEqual([]);
    const state = async () =>
      (
        await f.req
          .get(statePath)
          .set(headers)
          .query({ roomId: f.rooms[0].id })
          .expect(200)
      ).body.data.items[0].days[0];
    expect(await state()).toMatchObject({
      maintenance: 'BLOCKING',
      occupancy: 'VACANT',
      signing: 'BLOCKED',
    });
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/accept`)
      .set(headers)
      .expect(201);
    expect(await state()).toMatchObject({
      maintenance: 'NONE',
      occupancy: 'VACANT',
      signing: 'DIRECT',
    });
    expect(await availableRooms(f, 0, 30)).toEqual([f.rooms[0].id]);
  });

  it('出租与维护独立：已签合同保持出租，验收完成只解除维护', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    expect(signed.body.data.status).toBe('ACTIVE');
    const id = await createRenovation(f);
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data).toMatchObject({
      rentalStatus: 'RENTED',
      maintenanceStatus: 'MAINTENANCE',
    });
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/complete`)
      .set(headers)
      .send({ cost: 0 })
      .expect(201);
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/accept`)
      .set(headers)
      .expect(201);
    const restored = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(restored.body.data).toMatchObject({
      rentalStatus: 'RENTED',
      maintenanceStatus: 'NONE',
    });
  });

  it('不影响出租的工单不显示维护中，也不限制签约选房', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    await createRenovation(f, 0, 3, false);
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data).toMatchObject({
      rentalStatus: 'UNRENTED',
      maintenanceStatus: 'NONE',
    });
    expect(await availableRooms(f, 0, 30)).toEqual([
      f.rooms[0].id,
      f.rooms[1].id,
    ]);
  });

  it.each(['QUARTERLY', 'YEARLY'])(
    '拒绝新签 %s 付款周期时缺少首期房租确认的请求',
    async (rentCycle) => {
      enterFixture(app, headers);
      const f = await fixture();
      await f.req
        .post('/api/v1/staff/leases')
        .set(headers)
        .send({ ...f.lease, rentCycle, endDate: key(365) })
        .expect(400);
    },
  );

  it('提前 30 天录入租约，签约后立即出租且不依赖收款', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const result = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({
        ...f.lease,
        startDate: key(30),
        endDate: key(60),
        autoRenew: false,
      })
      .expect(201);
    expect(result.body.data.status).toBe('ACTIVE');
    const keys = '/api/v1/staff/leases/' + result.body.data.id + '/move-in';
    await f.req.post(keys).set(headers).send({ note: '提前交接' }).expect(409);
    expect((await f.req.get(keys).set(headers).expect(200)).body.data).toEqual(
      [],
    );
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data).toMatchObject({
      status: 'PENDING_MOVE_IN',
      rentalStatus: 'PENDING_MOVE_IN',
      handoverOn: key(30),
    });
    const lifecycle = app.get(LeaseLifecycleService);
    await lifecycle.completeDueHandovers(today.add(29, 'day').toDate());
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.rooms[0].id }),
    ).toMatchObject({ status: 'PENDING_MOVE_IN' });
    await lifecycle.completeDueHandovers(today.add(30, 'day').toDate());
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.rooms[0].id }),
    ).toMatchObject({ status: 'OCCUPIED', handoverOn: null });
    const clock = jest
      .spyOn(businessDates, 'businessToday')
      .mockReturnValue(key(30));
    try {
      await f.req
        .post(keys)
        .set(headers)
        .send({ note: '两把钥匙' })
        .expect(201);
      await f.req
        .post(keys)
        .set(headers)
        .send({ note: '重复交接' })
        .expect(409);
    } finally {
      clock.mockRestore();
    }
    const leaseId = result.body.data.id as string;
    expect(await dataSource.getRepository(Bill).countBy({ leaseId })).toBe(0);
    await app.get(BillingEngineService).billUpTo(leaseId, {
      horizon: startOfDay(key(29)).toDate(),
    });
    const detail = await f.req
      .get(`/api/v1/staff/leases/${leaseId}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data.startDate.slice(0, 10)).toBe(key(30));
    expect(detail.body.data.deposits).not.toHaveLength(0);
    for (const deposit of detail.body.data.deposits) {
      expect(deposit.transactions).toEqual([]);
    }

    for (const offset of [60, 61]) {
      await lifecycle.expireLeases(today.add(offset, 'day').toDate());
      expect(
        await dataSource.getRepository(Lease).findOneByOrFail({ id: leaseId }),
      ).toMatchObject({
        status: offset === 60 ? 'ACTIVE' : 'EXPIRED',
        occupiesRoom: true,
      });
      expect(
        await dataSource
          .getRepository(Room)
          .findOneByOrFail({ id: f.rooms[0].id }),
      ).toMatchObject({ status: 'OCCUPIED' });
    }
    expect(
      (await f.req.get(keys).set(headers).expect(200)).body.data,
    ).toMatchObject([{ note: '两把钥匙' }]);
    expect(await dataSource.getRepository(Checkout).countBy({ leaseId })).toBe(
      0,
    );
  });

  it.each(['initialWaterReading', 'initialPowerReading'])(
    '签约表底 %s 为空时拒绝写入；补录零读数后可以签约',
    async (meter) => {
      enterFixture(app, headers);
      const f = await fixture();
      const sign = (readings: Record<string, number | null>) =>
        f.req
          .post('/api/v1/staff/leases')
          .set(headers)
          .send({ ...f.lease, ...readings });
      await sign({ [meter]: null }).expect(400);
      expect(
        await dataSource
          .getRepository(Lease)
          .countBy({ roomId: f.lease.roomId }),
      ).toBe(0);
      expect(
        await dataSource
          .getRepository(Room)
          .findOneByOrFail({ id: f.lease.roomId }),
      ).toMatchObject({ status: RoomStatus.VACANT });
      const signed = await sign({ [meter]: 0 }).expect(201);
      expect(signed.body.data.status).toBe('ACTIVE');
      expect(
        await dataSource
          .getRepository(Bill)
          .countBy({ leaseId: signed.body.data.id }),
      ).toBeGreaterThan(0);
    },
  );

  it('同一手机号可用于两份合同，修改其中一份的租客资料不影响另一份', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const sign = (roomId: string) =>
      f.req
        .post('/api/v1/staff/leases')
        .set(headers)
        .send({ ...f.lease, roomId })
        .expect(201);
    const first = (await sign(f.rooms[0].id)).body.data;
    const second = (await sign(f.rooms[1].id)).body.data;
    expect(second.tenant.id).not.toBe(first.tenant.id);
    await f.req
      .patch('/api/v1/staff/tenants/' + second.tenant.id)
      .set(headers)
      .send({ name: '更新后的姓名' })
      .expect(200);
    const original = await f.req
      .get('/api/v1/staff/leases/' + first.id)
      .set(headers)
      .expect(200);
    expect(original.body.data.tenant).toMatchObject(f.lease.tenant);
  });

  it('两位租客同时签同一间房，仅胜方占房并出账，另一方获得房态冲突原因', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const contacts = [
      f.lease.tenant,
      { name: '第二位租客', phone: nextPhone() },
    ];
    const responses = await Promise.all(
      contacts.map((tenant) =>
        f.req
          .post('/api/v1/staff/leases')
          .set(headers)
          .send({ ...f.lease, tenant }),
      ),
    );
    const winners = responses.filter((response) => response.status === 201);
    expect(winners).toHaveLength(1);
    const refused = responses.find((response) => response.status !== 201)!;
    expect([400, 409]).toContain(refused.status);
    expect(refused.body.message).toContain('仅空置房间可以签约');
    const lease = winners[0].body.data;
    expect(lease.tenant).toMatchObject(contacts[responses.indexOf(winners[0])]);
    expect(
      await dataSource
        .getRepository(Tenant)
        .countBy({ phone: contacts[responses.indexOf(refused)].phone }),
    ).toBe(0);
    expect(
      await dataSource.getRepository(Lease).findBy({ roomId: f.lease.roomId }),
    ).toEqual([
      expect.objectContaining({
        id: lease.id,
        tenantId: lease.tenant.id,
        status: 'ACTIVE',
      }),
    ]);
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.lease.roomId }),
    ).toMatchObject({ status: RoomStatus.OCCUPIED });
    const bills = await dataSource
      .getRepository(Bill)
      .findBy({ leaseId: lease.id });
    expect(bills).toHaveLength(2);
    expect(bills).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: 'RENT',
          totalAmount: 1000,
          paidAmount: 0,
        }),
        expect.objectContaining({
          category: 'DEPOSIT',
          totalAmount: 1000,
          paidAmount: 0,
        }),
      ]),
    );
  });

  it('原合同续约保留 id、编号、押金与账单，记录条款变更', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const id = signed.body.data.id as string;
    const bills = await dataSource.getRepository(Bill).countBy({ leaseId: id });
    const deposits = await dataSource
      .getRepository(Deposit)
      .findBy({ leaseId: id });
    const renewed = await f.req
      .post(`/api/v1/staff/leases/${id}/renew`)
      .set(headers)
      .send({ endDate: key(60) })
      .expect(201);
    expect(renewed.body.data.leaseId).toBe(id);
    expect(
      await dataSource.getRepository(Lease).countBy({ roomId: f.rooms[0].id }),
    ).toBe(1);
    expect(await dataSource.getRepository(Bill).countBy({ leaseId: id })).toBe(
      bills,
    );
    expect(
      (await dataSource.getRepository(Deposit).findBy({ leaseId: id })).map(
        (deposit) => deposit.id,
      ),
    ).toEqual(deposits.map((deposit) => deposit.id));
    const detail = await f.req
      .get(`/api/v1/staff/leases/${id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      ref: signed.body.data.ref,
      status: 'ACTIVE',
      endDate: key(60),
      signedEndDate: key(30),
    });
    expect(detail.body.data.amendments).toHaveLength(1);
  });

  it('固定期满自动生成唯一无固定期限新约，原合同到期且房间继续占用', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const id = signed.body.data.id as string;
    await dataSource.getRepository(Lease).update(id, {
      startDate: today.subtract(30, 'day').toDate(),
      endDate: today.subtract(1, 'day').toDate(),
      signedEndDate: today.subtract(1, 'day').toDate(),
    });
    await Promise.all(
      [1, 2].map(() =>
        app
          .get(LeaseContinuationService)
          .autoRenewExpiredLeases(today.toDate()),
      ),
    );
    const detail = await f.req
      .get(`/api/v1/staff/leases/${id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      id,
      ref: signed.body.data.ref,
      status: 'EXPIRED',
      endDate: key(-1),
      occupiesRoom: false,
    });
    expect(
      await dataSource.getRepository(Lease).countBy({ roomId: f.rooms[0].id }),
    ).toBe(2);
    const successor = await dataSource
      .getRepository(Lease)
      .findOneByOrFail({ renewedFromLeaseId: id });
    expect(successor).toMatchObject({
      status: 'ACTIVE',
      startDate: key(0),
      endDate: null,
      occupiesRoom: true,
    });
    expect(successor.ref).not.toBe(signed.body.data.ref);
    expect(
      (
        await f.req
          .post(`/api/v1/staff/leases/${id}/checkout-plan`)
          .set(headers)
          .send({ terminateDate: key(0) })
      ).status,
    ).toBe(400);
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data.rentalStatus).toBe('RENTED');
  });
  it('续住期间办理的退房意向随新租约接续，原约正常到期', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const { body } = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const id = body.data.id as string;
    const plan = { terminateDate: key(36) };
    await f.req
      .post('/api/v1/staff/leases/' + id + '/checkout-plan')
      .set(headers)
      .send(plan)
      .expect(201);
    await dataSource.transaction((manager) =>
      app
        .get(LeaseContinuationService)
        .continueExpiredLease(manager, id, today.add(31, 'day').toDate()),
    );
    const leases = dataSource.getRepository(Lease);
    expect(await leases.findOneByOrFail({ id })).toMatchObject({
      status: 'EXPIRED',
      occupiesRoom: false,
      checkoutPlan: null,
    });
    expect(
      await leases.findOneByOrFail({ renewedFromLeaseId: id }),
    ).toMatchObject({
      status: 'ACTIVE',
      occupiesRoom: true,
      checkoutPlan: plan,
    });
  });

  it('升级已转不定期的旧合同保留编号和账单，新合同接续押金', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const { id, ref } = signed.body.data;
    const runner = (await migrationDatabase()).createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query("SELECT set_config('app.apartment_id',$1,true)", [
        f.apartmentId,
      ]);
      const migration = new LeaseContractLifecycle1797379200000();
      const bills = await runner.manager
        .getRepository(Bill)
        .countBy({ leaseId: id });
      const deposits = await runner.manager
        .getRepository(Deposit)
        .countBy({ leaseId: id });
      expect(bills).toBeGreaterThan(0);
      expect(deposits).toBeGreaterThan(0);
      await migration.down(runner);
      await runner.query(
        `UPDATE leases SET status='RENEWING',"startDate"=$2,"originalEndDate"=$3,"signedEndDate"=$3,"endDate"=NULL WHERE id=$1`,
        [id, key(-31), key(-1)],
      );
      await migration.up(runner);
      const leases = runner.manager.getRepository(Lease);
      expect(await leases.findOneByOrFail({ id })).toMatchObject({
        ref,
        status: 'EXPIRED',
        endDate: key(-1),
        occupiesRoom: false,
      });
      const successor = await leases.findOneByOrFail({
        renewedFromLeaseId: id,
      });
      expect(successor).toMatchObject({
        status: 'ACTIVE',
        startDate: key(0),
        endDate: null,
        occupiesRoom: true,
      });
      expect(successor.ref).not.toBe(ref);
      expect(
        await runner.manager
          .getRepository(Deposit)
          .countBy({ leaseId: successor.id }),
      ).toBe(deposits);
      expect(
        await runner.manager.getRepository(Bill).countBy({ leaseId: id }),
      ).toBe(bills);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('未约定续住时原租约到期，退房结算只解除占用，允许同房重新签约', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({
        ...f.lease,
        startDate: key(-3),
        endDate: key(-1),
        autoRenew: false,
        roomDepositAmount: 0,
      })
      .expect(201);
    const { id } = signed.body.data;
    expect(signed.body.data).toMatchObject({
      status: 'EXPIRED',
      occupiesRoom: true,
      checkoutPlan: null,
    });
    const path = `/api/v1/staff/leases/${id}`;
    await f.req
      .post(path + '/checkout-plan')
      .set(headers)
      .send({ terminateDate: key(0) })
      .expect(201);
    const selected = await f.req
      .get('/api/v1/staff/leases')
      .set(headers)
      .query({
        roomId: f.rooms[0].id,
        status: 'EXPIRED',
        activity: 'CHECKOUT_PLANNED',
      })
      .expect(200);
    expect(selected.body.data.total).toBe(1);
    await f.req
      .post(path + '/payments')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 1000, method: 'CASH' })
      .expect(201);
    await f.req
      .post(path + '/checkout-plan/settle')
      .set(headers)
      .send({
        finalWaterReading: 0,
        finalPowerReading: 0,
        refundMethod: 'CASH',
        paymentMethod: 'CASH',
      })
      .expect(201);
    expect((await f.req.get(path).set(headers)).body.data).toMatchObject({
      status: 'EXPIRED',
      occupiesRoom: false,
      checkoutPlan: null,
    });
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
  });

  it('退租意向独立于租约期限与出账，取消仅清除意向', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...f.lease, endDate: key(90) })
      .expect(201);
    const id = signed.body.data.id as string;
    const path = `/api/v1/staff/leases/${id}`;
    const bills = dataSource.getRepository(Bill);
    const beforeBills = await bills.countBy({ leaseId: id });
    const plan = { terminateDate: key(1), terminationReason: 'LANDLORD' };
    const started = await f.req
      .post(`${path}/checkout-plan`)
      .set(headers)
      .send(plan)
      .expect(201);
    expect(started.body.data).toEqual(plan);
    const timeline = await f.req
      .get(statePath)
      .set(headers)
      .query({ roomId: f.rooms[0].id, to: key(2) })
      .expect(200);
    expect(timeline.body.data.items[0].days[2]).toMatchObject({
      plan: 'CHECKOUT',
      planDate: key(1),
      expiry: 'NORMAL',
      occupancy: 'OCCUPIED',
      signing: 'BLOCKED',
    });
    expect(await bills.countBy({ leaseId: id })).toBe(beforeBills);
    expect(
      await dataSource.getRepository(Checkout).countBy({ leaseId: id }),
    ).toBe(0);
    const detail = await f.req.get(path).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({
      status: 'ACTIVE',
      signedEndDate: key(90),
      checkoutPlan: plan,
    });
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data).toMatchObject({
      status: 'PENDING_MOVE_OUT',
      rentalStatus: 'PENDING_MOVE_OUT',
      handoverOn: null,
    });
    await app
      .get(LeaseLifecycleService)
      .completeDueHandovers(today.add(2, 'day').toDate());
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.rooms[0].id }),
    ).toMatchObject({ status: 'PENDING_MOVE_OUT' });
    await f.req
      .post(`${path}/checkout-plan/settle`)
      .set(headers)
      .send({})
      .expect(400);
    const normalBilling = await app.get(BillingEngineService).billUpTo(id, {
      horizon: today.add(1, 'month').toDate(),
    });
    expect(normalBilling.billIds.length).toBeGreaterThan(0);
    const afterBilling = await bills.countBy({ leaseId: id });
    expect(afterBilling).toBeGreaterThan(beforeBills);
    await f.req.delete(`${path}/checkout-plan`).set(headers).expect(204);
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.rooms[0].id }),
    ).toMatchObject({ status: 'OCCUPIED' });
    const cancelled = await f.req.get(path).set(headers).expect(200);
    expect(cancelled.body.data).toMatchObject({
      status: 'ACTIVE',
      checkoutPlan: null,
    });
    expect(await bills.countBy({ leaseId: id })).toBe(afterBilling);

    const schedule = (days: number) =>
      f.req
        .post(path + '/checkout-plan')
        .set(headers)
        .send({ ...plan, terminateDate: key(days) });
    await schedule(2).expect(201);
    await schedule(3).expect(400);
    await f.req
      .delete(path + '/checkout-plan')
      .set(headers)
      .expect(204);
    await schedule(3).expect(201);
    const due = today.add(3, 'day').toDate();
    await app.get(LeaseLifecycleService).completeDueHandovers(due);
    await app.get(LeaseLifecycleService).expireLeases(due);
    expect(
      (await f.req.get(path).set(headers).expect(200)).body.data,
    ).toMatchObject({
      status: 'ACTIVE',
      checkoutPlan: { ...plan, terminateDate: key(3) },
    });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.rooms[0].id }),
    ).toMatchObject({ status: 'PENDING_MOVE_OUT' });
    expect(
      await dataSource.getRepository(Checkout).countBy({ leaseId: id }),
    ).toBe(0);
    expect(await bills.countBy({ leaseId: id })).toBe(afterBilling);
  });

  it('预订要求完整的联系人、手机号、房间和当天或未来的入住日期，到期后退出待签列表并自动取消', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const path = '/api/v1/staff/bookings';
    const data = {
      requestId: randomUUID(),
      depositAmount: 500,
      depositMethod: 'WECHAT',
      contactName: '预订测试',
      phone: '18800001234',
      roomId: f.rooms[0].id,
      checkInDate: businessToday(),
    };
    const clerk = await createMember(app, headers, ['lease:manage']);
    await f.req.post(path).set(clerk.headers).send(data).expect(403);
    for (const field of Object.keys(data)) {
      await f.req
        .post(path)
        .set(headers)
        .send({ ...data, [field]: undefined })
        .expect(400);
    }
    await f.req
      .post(path)
      .set(headers)
      .send({ ...data, checkInDate: '1970-01-01' })
      .expect(400);
    for (const depositAmount of [0, -1, 0.001]) {
      await f.req
        .post(path)
        .set(headers)
        .send({ ...data, depositAmount })
        .expect(400);
    }
    const created = await f.req.post(path).set(headers).send(data).expect(201);
    const id = created.body.data.id as string;
    const bookings = dataSource.getRepository(Booking);
    await f.req
      .patch(path + '/' + id + '/close')
      .set(headers)
      .expect(409);
    expect(await availableRooms(f, 0, 30)).not.toContain(data.roomId);
    expect(await bookings.findOneByOrFail({ id })).toMatchObject({
      closedAt: null,
      depositAmount: 500,
      refundedAt: null,
      paymentId: null,
    });
    await app.get(BookingsService).cancelExpired();
    expect(await bookings.findOneByOrFail({ id })).toMatchObject({
      checkInDate: businessToday(),
      closedAt: null,
    });
    const priorMonth = today.subtract(1, 'month').format('YYYY-MM');
    await bookings.update(id, {
      checkInDate: key(-1),
      depositPaidAt: new Date(`${priorMonth}-01T12:00:00+08:00`),
    });
    const rooms = await f.req
      .get('/api/v1/staff/rooms')
      .query({ apartmentId: f.apartmentId })
      .set(headers)
      .expect(200);
    expect(rooms.body.data.items).toContainEqual(
      expect.objectContaining({ id: data.roomId, hasOpenBooking: false }),
    );
    const open = await f.req
      .get(path)
      .query({ status: 'OPEN', keyword: data.contactName })
      .set(headers)
      .expect(200);
    expect(open.body.data.total).toBe(0);
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...f.lease, bookingId: id })
      .expect(409);
    await app.get(BookingsService).cancelExpired();
    expect((await bookings.findOneByOrFail({ id })).closedAt).toEqual(
      new Date(`${key(0)}T00:00:00+08:00`),
    );
    await app.get(BookingsService).cancelExpired();
    expect(await bookings.findOneByOrFail({ id })).toMatchObject({
      depositAmount: 500,
      refundedAt: null,
      paymentId: null,
    });
    expect(await availableRooms(f, 0, 30)).toContain(data.roomId);
    const summary = await app
      .get(LedgerService)
      .apartmentPeriod(f.apartmentId, key(0).slice(0, 7));
    const previous = await app
      .get(LedgerService)
      .apartmentPeriod(f.apartmentId, priorMonth);
    expect(previous.received).toBe(500);
    expect(previous.receivable).toBe(0);
    expect(summary.received).toBe(0);
    expect(summary.receivable).toBe(500);
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    expect(
      await dataSource
        .getRepository(Payment)
        .countBy({ leaseId: signed.body.data.id }),
    ).toBe(0);
  });

  it('从预订签约时仅结束来源预订，失败回滚，重复签约被拒绝', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const bookings = dataSource.getRepository(Booking);
    const [source, other] = await bookings.save([
      { contactName: '同名联系人', roomId: f.rooms[1].id },
      { contactName: '同名联系人' },
    ]);
    const sign = (roomId: string) =>
      f.req
        .post('/api/v1/staff/leases')
        .set(headers)
        .send({
          ...f.lease,
          roomId,
          bookingId: source.id,
        });
    const billing = jest.spyOn(app.get(BillingEngineService), 'billUpTo');
    try {
      billing.mockRejectedValueOnce(new Error('测试出账失败'));
      await sign(f.rooms[0].id).expect(500);
      expect(
        (await bookings.findOneByOrFail({ id: source.id })).closedAt,
      ).toBeNull();
    } finally {
      billing.mockRestore();
    }
    await sign(f.rooms[0].id).expect(201);
    expect((await bookings.findOneByOrFail({ id: source.id })).roomId).toBe(
      f.rooms[0].id,
    );
    await f.req
      .post('/api/v1/staff/bookings')
      .set(headers)
      .send({
        requestId: randomUUID(),
        depositAmount: 500,
        depositMethod: 'WECHAT',
        contactName: '预订测试',
        phone: '18800001234',
        roomId: f.rooms[0].id,
        checkInDate: businessToday(),
      })
      .expect(400);
    await sign(f.rooms[1].id).expect(409);
    const open = await f.req
      .get('/api/v1/staff/bookings')
      .query({ status: 'OPEN', keyword: '同名联系人' })
      .set(headers)
      .expect(200);
    expect(open.body.data.items).toEqual([
      expect.objectContaining({ id: other.id }),
    ]);
  });

  it('定金锁房，来源预订签约时只入账一次，多收金额留作预付款', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const path = '/api/v1/staff/bookings';
    const roomId = f.rooms[0].id;
    const data = {
      requestId: randomUUID(),
      contactName: '看房租客',
      phone: '18800001111',
      roomId,
      checkInDate: businessToday(),
      depositAmount: 3500.25,
      depositMethod: 'BANK_TRANSFER',
    };
    const reserve = (requestId: string) =>
      f.req
        .post(path)
        .set(headers)
        .send({ ...data, requestId });
    const secondId = randomUUID();
    const results = await Promise.all([
      reserve(data.requestId),
      reserve(secondId),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    const booking = results.find((r) => r.status === 201)!.body.data as Booking;
    const id = booking.id;
    const timeline = await f.req
      .get(statePath)
      .set(headers)
      .query({ roomId, to: key(1) })
      .expect(200);
    expect(timeline.body.data.items[0].days).toMatchObject([
      {
        booking: 'RESERVED',
        bookingId: id,
        occupancy: 'VACANT',
        signing: 'BOOKING_ONLY',
      },
      { booking: 'NONE', signing: 'DIRECT' },
    ]);
    await reserve(results[0].status === 201 ? data.requestId : secondId).expect(
      201,
    );
    await f.req
      .post(path)
      .set(headers)
      .send({
        ...data,
        requestId: results[0].status === 201 ? data.requestId : secondId,
        depositAmount: 1,
      })
      .expect(409);
    expect(await availableRooms(f, 0, 30)).not.toContain(roomId);
    await dataSource.getRepository(Booking).save({ contactName: '尚未选房' });
    const candidates = await f.req
      .get('/api/v1/staff/rooms')
      .set(headers)
      .query({
        apartmentId: f.apartmentId,
        status: 'VACANT',
        availableFrom: key(0),
      })
      .expect(200);
    expect(candidates.body.data.total).toBe(1);
    const ownRoom = await f.req
      .get('/api/v1/staff/rooms/options')
      .set(headers)
      .query({ roomId, bookingId: id, availableFrom: key(0) })
      .expect(200);
    expect(ownRoom.body.data.total).toBe(1);
    const sign = (dto: object) =>
      f.req
        .post('/api/v1/staff/leases')
        .set(headers)
        .send({ ...f.lease, ...dto });
    await sign({}).expect(409);
    await sign({ roomId: f.rooms[1].id, bookingId: id }).expect(409);
    await f.req.patch(`${path}/${id}/close`).set(headers).expect(409);

    const payments = dataSource.getRepository(Payment);
    const record = jest.spyOn(app.get(PaymentsService), 'recordLeasePayment');
    try {
      record.mockRejectedValueOnce(new Error('测试转款失败'));
      await sign({ bookingId: id }).expect(500);
      expect(
        await dataSource.getRepository(Booking).findOneByOrFail({ id }),
      ).toMatchObject({ closedAt: null, paymentId: null });
      expect(await dataSource.getRepository(Lease).countBy({ roomId })).toBe(0);
      expect(await availableRooms(f, 0, 30)).not.toContain(roomId);
    } finally {
      record.mockRestore();
    }
    const signed = await sign({ bookingId: id }).expect(201);
    const leaseId = signed.body.data.id as string;
    const [payment] = await payments.findBy({ leaseId });
    expect(payment).toMatchObject({
      amount: data.depositAmount,
      method: data.depositMethod,
      paidAt: new Date(booking.depositPaidAt!),
      recordedById: userId,
      note: '预订定金转入',
    });
    const bills = await dataSource.getRepository(Bill).findBy({ leaseId });
    const applied = bills.reduce((total, bill) => total + bill.paidAmount, 0);
    expect(applied).toBeGreaterThan(0);
    expect(payment.unallocatedAmount).toBeGreaterThan(0);
    expect(applied + payment.unallocatedAmount).toBeCloseTo(
      data.depositAmount,
      2,
    );
    expect(
      await dataSource.getRepository(Booking).findOneByOrFail({ id }),
    ).toMatchObject({ paymentId: payment.id });
    await sign({ bookingId: id }).expect(400);
    await reserve(results[0].status === 201 ? data.requestId : secondId).expect(
      201,
    );
    expect(await payments.countBy({ leaseId })).toBe(1);
  });

  it.each([0, 300])(
    '预订定金 %i 元锁房，核对取消或签约后首期及现金',
    async (amount) => {
      enterFixture(app, headers);
      const f = await fixture();
      const path = '/api/v1/staff/bookings';
      const reserved = await f.req
        .post(path + (amount ? '' : '/reserve'))
        .set(headers)
        .send({
          requestId: randomUUID(),
          roomId: f.lease.roomId,
          phone: f.lease.tenant.phone,
          contactName: '预订租客',
          checkInDate: key(0),
          ...(amount ? { depositAmount: amount, depositMethod: 'CASH' } : {}),
        })
        .expect(201);
      const id = reserved.body.data.id;
      const sign = (bookingId?: string) =>
        f.req
          .post('/api/v1/staff/leases')
          .set(headers)
          .send({ ...f.lease, bookingId });
      await sign().expect(409);
      expect(await dataSource.getRepository(Tenant).count()).toBe(0);
      if (!amount)
        await f.req
          .patch(path + '/' + id + '/close')
          .set(headers)
          .expect(200);
      const signed = await sign(amount ? id : undefined).expect(201);
      const leaseId = signed.body.data.id;
      if (amount) await sign(id).expect(400);
      const payments = await dataSource.getRepository(Payment).find();
      expect(payments).toMatchObject(
        amount ? [{ leaseId, amount, unallocatedAmount: 0 }] : [],
      );
      expect(
        await dataSource.getRepository(Booking).findOneByOrFail({ id }),
      ).toMatchObject({
        closedAt: expect.any(Date),
        paymentId: payments[0]?.id ?? null,
        depositAmount: amount || null,
      });
      const bills = await dataSource.getRepository(Bill).findBy({ leaseId });
      expect(
        bills.reduce((sum, b) => {
          expect(b.totalAmount).not.toBeNull();
          return sum + Number(b.totalAmount) - b.paidAmount;
        }, 0),
      ).toBe(2000 - amount);
      expect(await dataSource.getRepository(Lease).count()).toBe(1);
    },
  );

  it('维修 80 元完工、并发验收、实付和工单来源回查', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const base = '/api/v1/staff/';
    const post = (path: string, data = {}) =>
      f.req
        .post(base + path)
        .set(headers)
        .send(data);
    const order = await post('work-orders', {
      type: 'REPAIR',
      description: '换锁',
      apartmentId: f.apartmentId,
      roomIds: [f.rooms[0].id],
      affectsRental: false,
      expectedCompletionAt: key(2) + 'T12:00:00Z',
    }).expect(201);
    const id = order.body.data.id;
    const path = 'work-orders/' + id;
    const expenses = () =>
      dataSource.query(
        'SELECT id,"totalAmount"::int AS total,"paidAmount"::int AS paid FROM expenses WHERE "sourceWorkOrderId"=$1',
        [id],
      );
    await post(path + '/complete', { cost: 80 }).expect(201);
    expect(await expenses()).toEqual([]);
    const attempts = await Promise.all([
      post(path + '/accept'),
      post(path + '/accept'),
    ]);
    expect(attempts.map((r) => r.status).sort()).toEqual([201, 400]);
    const expenseId = attempts.find((r) => r.status === 201)!.body.data
      .expenseId;
    expect(await expenses()).toEqual([{ id: expenseId, total: 80, paid: 0 }]);
    await post('expenses/' + expenseId + '/pay', {
      requestId: randomUUID(),
      amount: 80,
      method: 'CASH',
    }).expect(201);
    expect(await expenses()).toEqual([{ id: expenseId, total: 80, paid: 80 }]);
    const orders = await f.req
      .get(base + 'work-orders')
      .query({ status: 'COMPLETED' })
      .set(headers)
      .expect(200);
    expect(orders.body.data.items).toMatchObject([
      { id, expenseId, status: 'COMPLETED', cost: 80 },
    ]);
  });

  it('整栋退出释放在租及到期占用，保留已退房合同、押金、预付与欠款', async () => {
    enterFixture(app, headers);
    const f = await fixture();
    const post = (path: string, input: object) =>
      f.req
        .post('/api/v1/staff/' + path)
        .set(headers)
        .send(input);
    const sign = async (roomId: string, past: boolean) => {
      const result = await post('leases', {
        ...f.lease,
        roomId,
        tenant: { name: '退出核账', phone: nextPhone() },
        ...(past
          ? {
              startDate: key(-3),
              endDate: key(-1),
              autoRenew: false,
              roomDepositAmount: 0,
            }
          : {}),
      }).expect(201);
      return result.body.data.id as string;
    };
    const ended = await sign(f.rooms[0].id, true);
    const plan = 'leases/' + ended + '/checkout-plan';
    await post(plan, { terminateDate: key(0) }).expect(201);
    const pay = (id: string, amount: number) =>
      post('leases/' + id + '/payments', {
        requestId: randomUUID(),
        amount,
        method: 'CASH',
      }).expect(201);
    await pay(ended, 1000);
    await post(plan + '/settle', {
      finalWaterReading: 0,
      finalPowerReading: 0,
      refundMethod: 'CASH',
      paymentMethod: 'CASH',
    }).expect(201);
    const current = await sign(f.rooms[0].id, false);
    await pay(current, 2150);
    const expired = await sign(f.rooms[1].id, true);
    const lease = (id: string) =>
      dataSource.getRepository(Lease).findOneByOrFail({ id });
    const history = await lease(ended);
    expect(history.occupiesRoom).toBe(false);
    expect(await lease(expired)).toMatchObject({
      status: 'EXPIRED',
      occupiesRoom: true,
    });
    const snapshot = async () => ({
      bills: await dataSource
        .getRepository(Bill)
        .find({ order: { id: 'ASC' } }),
      payments: await dataSource
        .getRepository(Payment)
        .find({ order: { id: 'ASC' } }),
      deposits: await dataSource
        .getRepository(Deposit)
        .find({ order: { id: 'ASC' } }),
    });
    const before = await snapshot();
    expect(before.payments).toContainEqual(
      expect.objectContaining({ leaseId: current, unallocatedAmount: 150 }),
    );
    expect(before.deposits).toContainEqual(
      expect.objectContaining({
        leaseId: current,
        paidAmount: 1000,
        deductedAmount: 0,
        refundedAmount: 0,
      }),
    );
    expect(before.bills).toContainEqual(
      expect.objectContaining({
        leaseId: expired,
        paidAmount: 0,
        totalAmount: 1000,
      }),
    );
    const url =
      'master-leases/' + (await lease(current)).masterLeaseId + '/exit';
    const preview = await f.req
      .get('/api/v1/staff/' + url + '/preview')
      .set(headers)
      .expect(200);
    const input = {
      previewToken: preview.body.data.token,
      exitedAt: new Date().toISOString(),
      income: 250,
      expense: 80,
    };
    const ledger = () =>
      app.get(LedgerService).apartmentPeriod(f.apartmentId, key(0).slice(0, 7));
    const original = await ledger();
    await post(url, input).expect(204);
    await post(url, input).expect(204);
    expect(await ledger()).toMatchObject({
      received: original.received + 250,
      paid: original.paid + 80,
    });
    expect(await lease(ended)).toEqual(history);
    expect(await lease(current)).toMatchObject({
      status: 'TERMINATED',
      occupiesRoom: false,
    });
    expect((await lease(expired)).occupiesRoom).toBe(false);
    expect(await snapshot()).toEqual(before);
    const denied = await post('leases', f.lease);
    expect([400, 409]).toContain(denied.status);
    expect(await dataSource.getRepository(Lease).count()).toBe(3);
    expect(await snapshot()).toEqual(before);
  });

  it.each([true, false])(
    '零费维修跳过验收=%s，完成后不生成支出',
    async (skip) => {
      enterFixture(app, headers);
      const f = await fixture();
      const base = '/api/v1/staff/';
      await f.req
        .patch(base + 'apartment-admin/settings')
        .set(headers)
        .send({
          billingLeadDays: 2,
          meterReadingReminderDays: 0,
          skipWorkOrderAcceptance: skip,
        })
        .expect(200);
      const order = await f.req
        .post(base + 'work-orders')
        .set(headers)
        .send({
          type: 'REPAIR',
          description: '换锁',
          apartmentId: f.apartmentId,
          roomIds: [f.rooms[0].id],
          affectsRental: false,
          expectedCompletionAt: key(2) + 'T12:00:00Z',
        })
        .expect(201);
      const id = order.body.data.id;
      const path = base + 'work-orders/' + id;
      const done = await f.req
        .post(path + '/complete')
        .set(headers)
        .send({ cost: 0 })
        .expect(201);
      expect(done.body.data.status).toBe(
        skip ? 'COMPLETED' : 'PENDING_ACCEPTANCE',
      );
      await f.req
        .post(path + '/accept')
        .set(headers)
        .send({})
        .expect(skip ? 400 : 201);
      expect(
        await dataSource.query(
          'SELECT id FROM expenses WHERE "sourceWorkOrderId"=$1',
          [id],
        ),
      ).toEqual([]);
    },
  );
});
