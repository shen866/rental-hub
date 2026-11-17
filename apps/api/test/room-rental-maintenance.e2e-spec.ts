import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { RetireLegacyRoomStatuses1795400020000 } from '../src/database/migrations/1795400020000-RetireLegacyRoomStatuses';
import {
  Room,
  RoomStatus,
} from '../src/modules/apartments/entities/room.entity';
import { SeparateRoomBookings1795400021000 } from '../src/database/migrations/1795400021000-SeparateRoomBookings';
import { Booking } from '../src/modules/bookings/entities/booking.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Deposit } from '../src/modules/leases/entities/deposit.entity';
import { LeaseLifecycleService } from '../src/modules/leases/services/lease-lifecycle.service';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import {
  activateApartment,
  createTestApp,
  createUserAndOrg,
  randomPhone,
} from './helpers';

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
    const user = await createUserAndOrg(app);
    headers = user.headers;
    userId = user.userId;
  });
  afterAll(async () => {
    await app.close();
  });

  /** 每个用例创建独立房源、两间房和租客，使用真实签约与工单端点。 */
  async function fixture() {
    const req = request(app.getHttpServer());
    const created = await req
      .post('/api/v1/staff/apartments')
      .set(headers)
      .send({ name: `装修-${randomUUID()}`, address: '测试地址' })
      .expect(201);
    expect(created.body.data.status).toBe('PREPARING');
    const apartmentId = created.body.data.id as string;
    await activateApartment(app, headers, apartmentId);
    await req
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: '101' }, { roomNo: '102' }] })
      .expect(201);
    const rooms = await dataSource
      .getRepository(Room)
      .find({ where: { apartmentId }, order: { roomNo: 'ASC' } });
    const tenant = await dataSource
      .getRepository(Tenant)
      .save({ name: '租客', phone: randomPhone() });
    const lease = {
      roomId: rooms[0].id,
      tenantId: tenant.id,
      startDate: key(0),
      endDate: key(30),
      rentAmount: 1000,
      rentCycle: 'MONTHLY',
      waterUnitPrice: 4,
      powerUnitPrice: 0.8,
      roomDepositAmount: 1000,
      keyDepositAmount: 0,
      initialWaterReading: 0,
      initialPowerReading: 0,
    };
    return { req, apartmentId, rooms, lease };
  }

  /** 创建计划，再通过开工端点启用可用性限制。 */
  async function createRenovation(
    f: Awaited<ReturnType<typeof fixture>>,
    from = 0,
    to = 3,
  ) {
    const result = await f.req
      .post('/api/v1/staff/work-orders')
      .set(headers)
      .send({
        apartmentId: f.apartmentId,
        roomIds: [f.rooms[0].id],
        type: 'RENOVATION',
        description: '101 装修',
        startDate: key(from),
        endDate: key(to),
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

  it('房间接口以数量保存户型，区分零和未知并校验整数', async () => {
    const f = await fixture();
    const batchPath = `/api/v1/staff/apartments/${f.apartmentId}/rooms/batch`;
    await f.req
      .post(batchPath)
      .set(headers)
      .send({ rooms: [{ roomNo: '103', bedroomCount: -1 }] })
      .expect(400);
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
    expect(room).not.toHaveProperty('layout');

    const roomPath = `/api/v1/staff/rooms/${room.id}`;
    await f.req
      .patch(roomPath)
      .set(headers)
      .send({ bathroomCount: 1.5 })
      .expect(400);
    await f.req
      .patch(roomPath)
      .set(headers)
      .send({ bathroomCount: null })
      .expect(200);
    const detail = await f.req.get(roomPath).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({
      bedroomCount: 2,
      livingRoomCount: 1,
      bathroomCount: null,
    });
  });

  it('房间楼层仅能在创建时设置', async () => {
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
      await f.req.patch(roomPath).set(headers).send({ floor }).expect(400);
    }
    await f.req.patch(roomPath).set(headers).send({ area: 20 }).expect(200);
    const detail = await f.req.get(roomPath).set(headers).expect(200);
    expect(detail.body.data).toMatchObject({ floor: 1, area: 20 });
  });

  it('统一工单支持多房间和筛选，且维修和装修不能执行对方的操作', async () => {
    const f = await fixture();
    const url = '/api/v1/staff/work-orders';
    const roomIds = f.rooms.map(({ id }) => id);
    const repair = { type: 'REPAIR', description: '修门', assignee: '执行人' };
    await f.req
      .post(url)
      .set(headers)
      .send({ ...repair, roomIds })
      .expect(400);
    const assigned = await f.req
      .post(url)
      .set(headers)
      .send({ ...repair, roomIds: [roomIds[0]] })
      .expect(201);
    expect(assigned.body.data.status).toBe('ASSIGNED');
    await f.req
      .post(`${url}/${assigned.body.data.id}/start`)
      .set(headers)
      .expect(400);
    expect(await availableRooms(f, 0, 3)).toEqual(roomIds);

    const planned = await f.req
      .post(url)
      .set(headers)
      .send({
        type: 'RENOVATION',
        description: '两间房重新粉刷',
        apartmentId: f.apartmentId,
        roomIds,
        startDate: key(0),
        endDate: key(3),
      })
      .expect(201);
    const id = planned.body.data.id as string;
    await f.req
      .post(`${url}/${id}/assign`)
      .set(headers)
      .send({ assignee: '师傅' })
      .expect(400);

    const firstPage = await f.req
      .get(url)
      .set(headers)
      .query({ apartmentId: f.apartmentId, pageSize: 1 })
      .expect(200);
    expect(firstPage.body.data.total).toBe(2);
    expect(firstPage.body.data.items).toHaveLength(1);
    const filtered = await f.req
      .get(url)
      .set(headers)
      .query({ type: 'RENOVATION', roomId: roomIds[1], scope: 'OPEN' })
      .expect(200);
    expect(filtered.body.data).toMatchObject({
      total: 1,
      items: [
        {
          id,
          status: 'PLANNED',
          rooms: f.rooms.map(({ id, roomNo }) => ({ id, roomNo })),
        },
      ],
    });

    await f.req.post(`${url}/${id}/start`).set(headers).expect(201);
    expect(await availableRooms(f, 0, 3)).toEqual([]);
    await f.req
      .post(`${url}/${id}/complete`)
      .set(headers)
      .send({ cost: 20, costBearer: 'TENANT' })
      .expect(400);
    await f.req.post(`${url}/${id}/complete`).set(headers).expect(201);
    expect(await availableRooms(f, 0, 3)).toEqual(roomIds);
  });

  it('旧镜像与新镜像写入的工单可互读，回滚保留装修范围和状态', async () => {
    const f = await fixture();
    const oldId = randomUUID();
    await dataSource.query(
      `INSERT INTO work_orders (id, "roomId", type, description, "createdById")
       VALUES ($1, $2, 'CLEANING', '旧版登记', $3)`,
      [oldId, f.rooms[0].id, userId],
    );
    const list = await f.req
      .get('/api/v1/staff/work-orders')
      .set(headers)
      .query({ apartmentId: f.apartmentId })
      .expect(200);
    expect(list.body.data.items).toMatchObject([
      { id: oldId, status: 'REPORTED' },
    ]);
    await f.req
      .post(`/api/v1/staff/work-orders/${oldId}/assign`)
      .set(headers)
      .send({ assignee: '保洁员' })
      .expect(201);
    await expect(
      dataSource.query(
        'SELECT status, assignee FROM work_orders WHERE id = $1',
        [oldId],
      ),
    ).resolves.toEqual([{ status: 'ASSIGNED', assignee: '保洁员' }]);

    const renovationId = await createRenovation(f);
    await f.req
      .post(`/api/v1/staff/work-orders/${renovationId}/start`)
      .set(headers)
      .expect(201);
    await expect(
      dataSource.query(
        'SELECT status, "roomIds" FROM renovations WHERE id = $1',
        [renovationId],
      ),
    ).resolves.toEqual([{ status: 'IN_PROGRESS', roomIds: [f.rooms[0].id] }]);
    await dataSource.query(
      "UPDATE renovations SET status = 'COMPLETED' WHERE id = $1",
      [renovationId],
    );
    expect(await availableRooms(f, 0, 3)).toContain(f.rooms[0].id);
  });

  it('装修只限制所选房间与时间，完工即释放限制', async () => {
    const f = await fixture();
    const id = await createRenovation(f);
    expect(await availableRooms(f, 0, 30)).toContain(f.rooms[0].id);
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/start`)
      .set(headers)
      .expect(201);
    const apartment = await f.req
      .get(`/api/v1/staff/apartments/${f.apartmentId}`)
      .set(headers)
      .expect(200);
    expect(apartment.body.data).toMatchObject({
      status: 'OPERATING',
      isRenovating: true,
    });
    expect(await availableRooms(f, 0, 30)).toEqual([f.rooms[1].id]);
    expect(await availableRooms(f, 3, 3)).not.toContain(f.rooms[0].id);
    expect(await availableRooms(f, 4, 30)).toContain(f.rooms[0].id);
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
      .expect(201);
    expect(await availableRooms(f, 0, 30)).toContain(f.rooms[0].id);
  });

  it('出租与维护独立：已签合同保持出租，取消装修只解除维护', async () => {
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    expect(signed.body.data.status).toBe('ACTIVE');
    const id = await createRenovation(f);
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/start`)
      .set(headers)
      .expect(201);
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data).toMatchObject({
      rentalStatus: 'RENTED',
      maintenanceStatus: 'MAINTENANCE',
    });
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/cancel`)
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

  it('未来施工不提前显示维护中，租期与施工期重叠时仍不可选', async () => {
    const f = await fixture();
    const id = await createRenovation(f, 3, 4);
    await f.req
      .post(`/api/v1/staff/work-orders/${id}/start`)
      .set(headers)
      .expect(201);
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data).toMatchObject({
      rentalStatus: 'UNRENTED',
      maintenanceStatus: 'NONE',
    });
    expect(await availableRooms(f, 0, 2)).toContain(f.rooms[0].id);
    expect(await availableRooms(f, 3, 4)).not.toContain(f.rooms[0].id);
    expect(await availableRooms(f, 5, 30)).toContain(f.rooms[0].id);
  });

  it('创建合同最多提前 7 天，签约后立即出租且不依赖收款', async () => {
    const f = await fixture();
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...f.lease, startDate: key(8) })
      .expect(400);
    const result = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send({ ...f.lease, startDate: key(7) })
      .expect(201);
    expect(result.body.data.status).toBe('ACTIVE');
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data.rentalStatus).toBe('RENTED');
    const detail = await f.req
      .get(`/api/v1/staff/leases/${result.body.data.id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data.deposits).not.toHaveLength(0);
    for (const deposit of detail.body.data.deposits) {
      expect(deposit.transactions).toEqual([]);
    }
  });

  it('原合同续约保留 id、编号、押金与账单，记录条款变更', async () => {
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

  it('未约定退房则到期自动沿用原合同，转为不定期续约并继续占用', async () => {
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
    await app.get(LeaseLifecycleService).autoRenewExpiredLeases(today.toDate());
    const detail = await f.req
      .get(`/api/v1/staff/leases/${id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      id,
      ref: signed.body.data.ref,
      status: 'RENEWING',
      endDate: null,
      originalEndDate: key(-1),
    });
    expect(
      await dataSource.getRepository(Lease).countBy({ roomId: f.rooms[0].id }),
    ).toBe(1);
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data.rentalStatus).toBe('RENTED');
  });
  it('原约期限与当前状态分离，提前解约进入待退房并保留赔偿依据', async () => {
    const f = await fixture();
    const signed = await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const id = signed.body.data.id as string;
    await dataSource.getRepository(Lease).update(id, {
      endDate: null,
      originalEndDate: today.subtract(1, 'day').toDate(),
    });
    const started = await f.req
      .post(`/api/v1/staff/leases/${id}/terminate`)
      .set(headers)
      .send({
        initiateOnly: true,
        terminateDate: key(0),
        terminationReason: 'LANDLORD',
      })
      .expect(201);
    expect(started.body.data).toMatchObject({
      isEarly: true,
      signedEndDate: key(30),
      liabilityEndDate: key(30),
    });
    const checkoutId = started.body.data.checkoutId as string;
    const checkout = await f.req
      .get(`/api/v1/staff/checkouts/${checkoutId}`)
      .set(headers)
      .expect(200);
    expect(checkout.body.data).toMatchObject({
      leaseId: id,
      status: 'INSPECTED',
    });
    const room = await f.req
      .get(`/api/v1/staff/rooms/${f.rooms[0].id}`)
      .set(headers)
      .expect(200);
    expect(room.body.data.status).toBe('OCCUPIED');
    const detail = await f.req
      .get(`/api/v1/staff/leases/${id}`)
      .set(headers)
      .expect(200);
    expect(detail.body.data).toMatchObject({
      status: 'PENDING_CHECKOUT',
      signedEndDate: key(30),
      isTerminating: true,
    });
  });

  it('旧房态回填保留租约占用与空置起算日', async () => {
    const f = await fixture();
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const vacantSince = today.subtract(20, 'day').toDate();
    const runner = dataSource.createQueryRunner();
    try {
      await runner.query(
        "UPDATE rooms SET status = 'RENOVATING' WHERE id = $1",
        [f.rooms[0].id],
      );
      await runner.query(
        `UPDATE rooms SET status = 'PREPARING', "vacantSince" = $2 WHERE id = $1`,
        [f.rooms[1].id, vacantSince],
      );
      await new RetireLegacyRoomStatuses1795400020000().up(runner);

      const rooms = await runner.manager.getRepository(Room).find({
        where: { apartmentId: f.apartmentId },
        order: { roomNo: 'ASC' },
      });
      expect(rooms).toMatchObject([
        { status: RoomStatus.OCCUPIED, vacantSince: null },
        { status: RoomStatus.VACANT, vacantSince },
      ]);
    } finally {
      await runner.release();
    }
  });
  it('新增和结束独立预订不会占用房间或阻止签约', async () => {
    const f = await fixture();
    const created = await f.req
      .post('/api/v1/staff/bookings')
      .set(headers)
      .send({ contactName: '看房租客', phone: '18800001111', note: '意向 101' })
      .expect(201);
    const id = created.body.data.id as string;
    expect(created.body.data).toMatchObject({
      contactName: '看房租客',
      closedAt: null,
    });
    const list = await f.req
      .get('/api/v1/staff/bookings')
      .set(headers)
      .expect(200);
    expect(list.body.data.items).toContainEqual(
      expect.objectContaining({ id }),
    );
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);

    await f.req
      .patch(`/api/v1/staff/bookings/${id}/close`)
      .set(headers)
      .expect(200);
    const closed = await dataSource
      .getRepository(Booking)
      .findOneByOrFail({ id });
    expect(closed.closedAt).toBeInstanceOf(Date);
    await f.req
      .patch(`/api/v1/staff/bookings/${id}/close`)
      .set(headers)
      .expect(200);
    expect(
      await dataSource.getRepository(Booking).findOneByOrFail({ id }),
    ).toMatchObject({ closedAt: closed.closedAt });
    expect(
      await dataSource
        .getRepository(Room)
        .findOneByOrFail({ id: f.rooms[0].id }),
    ).toMatchObject({ status: RoomStatus.OCCUPIED });
  });

  it('迁移旧预订时释放无租约房间并保留独立记录', async () => {
    const f = await fixture();
    await f.req
      .post('/api/v1/staff/leases')
      .set(headers)
      .send(f.lease)
      .expect(201);
    const runner = dataSource.createQueryRunner();
    try {
      await runner.query(
        "UPDATE rooms SET status = 'RESERVED' WHERE id IN ($1, $2)",
        [f.rooms[0].id, f.rooms[1].id],
      );
      const bookings = runner.manager.getRepository(Booking);
      const count = await bookings.count();
      await new SeparateRoomBookings1795400021000().up(runner);
      expect(await bookings.count()).toBe(count + 1);
      expect(await bookings.find()).toContainEqual(
        expect.objectContaining({
          note: expect.stringContaining(' · 102'),
          contactName: null,
        }),
      );
      const rooms = await runner.manager.getRepository(Room).find({
        where: { apartmentId: f.apartmentId },
        order: { roomNo: 'ASC' },
      });
      expect(rooms).toMatchObject([
        { status: RoomStatus.OCCUPIED },
        { status: RoomStatus.VACANT },
      ]);
    } finally {
      await runner.release();
    }
  });
});
