import {
  createMember,
  createTestApp,
  createUser,
  enterFixture,
  nextPhone,
} from './helpers';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { AuditService } from '../src/modules/audit';
import { businessToday, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { Bill } from '../src/modules/bills/entities/bill.entity';
import { Payment } from '../src/modules/bills/entities/payment.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { Tenant } from '../src/modules/tenants/entities/tenant.entity';
import { createPaidLease } from './paid-lease.fixture';

describe('经营记录永久删除 (e2e)', () => {
  let app: INestApplication;
  let db: DataSource;
  let headers: Record<string, string>;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    headers = (await createUser(app, 'owner')).headers;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('删除已收款租约后清除归属账务并释放房间，保留租客和其他房间', async () => {
    enterFixture(app, headers);
    const { req, id, apartmentId } = await createPaidLease(app, headers);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const url = `/api/v1/staff/leases/${id}`;
    const staff = await createMember(app, headers, 'administrator');
    await req.delete(url).set(staff.headers).expect(403);
    expect(
      await db.getRepository(Payment).countBy({ leaseId: id }),
    ).toBeGreaterThan(0);
    const requestId = randomUUID();
    await db.query(
      `INSERT INTO cash_request_ids ("requestId",kind,"targetId") VALUES ($1,'lease-payment',$2)`,
      [requestId, id],
    );

    await req.delete(url).set(headers).expect(200);
    await req.get(url).set(headers).expect(404);
    expect(await db.getRepository(Bill).countBy({ leaseId: id })).toBe(0);
    expect(await db.getRepository(Payment).countBy({ leaseId: id })).toBe(0);
    expect(
      await db.query('SELECT id FROM deposits WHERE "leaseId"=$1', [id]),
    ).toEqual([]);
    expect(
      await db.query('SELECT id FROM bill_statements WHERE "leaseId"=$1', [id]),
    ).toEqual([]);
    expect(
      await db.query(
        'SELECT "requestId" FROM cash_request_ids WHERE "requestId"=$1',
        [requestId],
      ),
    ).toEqual([]);
    expect(
      await db.getRepository(Tenant).existsBy({ id: lease.tenantId }),
    ).toBe(true);
    expect(
      await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
    ).toMatchObject({
      status: 'VACANT',
      handoverOn: null,
    });
    expect(await db.getRepository(Room).countBy({ apartmentId })).toBe(2);
    expect(
      await db.query(
        'SELECT action FROM operation_audits WHERE "targetId"=$1',
        [id],
      ),
    ).toContainEqual({ action: 'lease.delete' });
  });

  it('批量删除核对权限和完整范围，清理关联账务并逐间审计', async () => {
    enterFixture(app, headers);
    const { req, id, apartmentId } = await createPaidLease(app, headers);
    const rooms = db.getRepository(Room);
    const ids = (await rooms.findBy({ apartmentId })).map((room) => room.id);
    expect(ids).toHaveLength(2);
    const staff = await createMember(app, headers, 'administrator');
    const remove = (roomIds: string[], auth = headers) =>
      req.post('/api/v1/staff/rooms/batch-delete').set(auth).send({ roomIds });
    await remove(ids, staff.headers).expect(403);
    await remove([]).expect(400);
    await remove([ids[0], ids[0]]).expect(400);
    await remove([...ids, randomUUID()]).expect(404);
    expect(await rooms.countBy({ apartmentId })).toBe(2);
    expect(await db.getRepository(Payment).existsBy({ leaseId: id })).toBe(
      true,
    );
    await remove(ids).expect(200);
    expect(await rooms.countBy({ apartmentId })).toBe(0);
    expect(await db.getRepository(Payment).existsBy({ leaseId: id })).toBe(
      false,
    );
    expect(
      await db.query(
        `SELECT "targetId" FROM operation_audits WHERE action='room.delete' AND "targetId"::text=ANY($1::text[])`,
        [ids],
      ),
    ).toHaveLength(2);
  });

  it('删除已占用房间级联租约、预订和仪表，原房号可重新使用', async () => {
    enterFixture(app, headers);
    const { req, id, apartmentId } = await createPaidLease(app, headers);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ id: lease.roomId });
    await db.query(
      'INSERT INTO bookings ("roomId","contactName") VALUES ($1,$2)',
      [room.id, '历史预订'],
    );
    await req.delete(`/api/v1/staff/rooms/${room.id}`).set(headers).expect(200);

    expect(
      await db
        .getRepository(Room)
        .findOne({ where: { id: room.id }, withDeleted: true }),
    ).toBeNull();
    expect(await db.getRepository(Lease).existsBy({ id })).toBe(false);
    expect(
      await db.query('SELECT id FROM bookings WHERE "roomId"=$1', [room.id]),
    ).toEqual([]);
    expect(
      await db.query('SELECT id FROM meters WHERE "roomId"=$1', [room.id]),
    ).toEqual([]);
    expect(await db.getRepository(Room).countBy({ apartmentId })).toBe(1);
    await req
      .post(`/api/v1/staff/apartments/${apartmentId}/rooms/batch`)
      .set(headers)
      .send({ rooms: [{ roomNo: room.roomNo }] })
      .expect(201);
    expect(
      await db
        .getRepository(Room)
        .countBy({ apartmentId, roomNo: room.roomNo }),
    ).toBe(1);
  });

  it('房东可编辑但不可删除，仍可单独删除拿房合同', async () => {
    enterFixture(app, headers);
    const { req, id, apartmentId } = await createPaidLease(app, headers);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const contractUrl = `/api/v1/staff/master-leases/${lease.masterLeaseId}`;
    const contract = await req.get(contractUrl).set(headers).expect(200);
    const landlordUrl = `/api/v1/staff/landlords/${contract.body.data.landlordId}`;

    await req.delete(landlordUrl).set(headers).expect(404);
    await req
      .patch(landlordUrl)
      .set(headers)
      .send({ name: '更新后的房东' })
      .expect(200);
    const landlord = await req.get(landlordUrl).set(headers).expect(200);
    expect(landlord.body.data.name).toBe('更新后的房东');
    await req.get(contractUrl).set(headers).expect(200);
    const result = await req
      .get(`/api/v1/staff/apartments/${apartmentId}`)
      .set(headers)
      .expect(200);
    expect(result.body.data).toMatchObject({
      status: 'OPERATING',
      currentMasterLeaseId: lease.masterLeaseId,
    });
    expect(await db.getRepository(Lease).existsBy({ id })).toBe(true);
    expect(
      await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
    ).toMatchObject({
      status: 'OCCUPIED',
    });

    await req.delete(contractUrl).set(headers).expect(200);
    await req.get(contractUrl).set(headers).expect(404);
    await req.get(landlordUrl).set(headers).expect(200);
  });

  it('删除租客同时清除续租换房下游租约和来源预订', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers);
    const successor = await createPaidLease(app, headers);
    const original = await db
      .getRepository(Lease)
      .findOneByOrFail({ id: f.id });
    const next = await db
      .getRepository(Lease)
      .findOneByOrFail({ id: successor.id });
    await db
      .getRepository(Lease)
      .update(successor.id, { transferFromLeaseId: f.id });
    const payment = await db
      .getRepository(Payment)
      .findOneByOrFail({ leaseId: f.id });
    const [{ id: bookingId }] = await db.query<{ id: string }[]>(
      `INSERT INTO bookings ("contactName","roomId","paymentId","closedAt","depositAmount","depositMethod","depositPaidAt","recordedById","checkInDate")
       VALUES ('已签预订',$1,$2,now(),100,'CASH',now(),$3,current_date) RETURNING id`,
      [original.roomId, payment.id, payment.recordedById],
    );

    await f.req
      .delete(`/api/v1/staff/tenants/${original.tenantId}`)
      .set(headers)
      .expect(200);
    expect(await db.getRepository(Lease).existsBy({ id: f.id })).toBe(false);
    expect(await db.getRepository(Lease).existsBy({ id: successor.id })).toBe(
      false,
    );
    expect(await db.getRepository(Tenant).existsBy({ id: next.tenantId })).toBe(
      true,
    );
    expect(
      await db.query('SELECT id FROM bookings WHERE id=$1', [bookingId]),
    ).toEqual([]);
    expect(
      await db.getRepository(Room).findOneByOrFail({ id: next.roomId }),
    ).toMatchObject({
      status: 'VACANT',
    });
  });

  it('审计写入失败时回滚租约、账务及房态', async () => {
    enterFixture(app, headers);
    const { req, id } = await createPaidLease(app, headers);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const audit = jest.spyOn(app.get(AuditService), 'record');
    try {
      audit.mockRejectedValueOnce(new Error('测试审计写入失败'));
      await req.delete(`/api/v1/staff/leases/${id}`).set(headers).expect(500);
      expect(await db.getRepository(Lease).existsBy({ id })).toBe(true);
      expect(
        await db.getRepository(Payment).countBy({ leaseId: id }),
      ).toBeGreaterThan(0);
      expect(
        await db.getRepository(Room).findOneByOrFail({ id: lease.roomId }),
      ).toMatchObject({
        status: 'OCCUPIED',
      });
    } finally {
      audit.mockRestore();
    }
  });

  it('删除未出账的预约服务，已出账服务仍须停用', async () => {
    enterFixture(app, headers);
    const { req, path } = await createPaidLease(app, headers);
    const today = businessToday();
    const create = (name: string, startDate: string) =>
      req
        .post(`${path}/recurring`)
        .set(headers)
        .send({ name, startDate, monthlyAmount: 25 })
        .expect(201);
    const pending = await create(
      '尚未开始的服务',
      startOfDay(today).add(45, 'day').format('YYYY-MM-DD'),
    );
    await req
      .delete(`${path}/recurring/${pending.body.data.id}`)
      .set(headers)
      .expect(200);
    const signedStart = startOfDay(today)
      .subtract(10, 'day')
      .format('YYYY-MM-DD');
    const billed = await create('随首期租金出账的服务', signedStart);
    await req
      .delete(`${path}/recurring/${billed.body.data.id}`)
      .set(headers)
      .expect(409);
  });

  it('允许删除最新未出账读数，拒绝删除较早读数', async () => {
    enterFixture(app, headers);
    const { req, id } = await createPaidLease(app, headers);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const [meter] = await db.query<{ id: string }[]>(
      'SELECT id FROM meters WHERE "roomId"=$1',
      [lease.roomId],
    );
    const [{ id: readingId }] = await db.query<{ id: string }[]>(
      `INSERT INTO meter_readings ("meterId","leaseId",month,value)
       VALUES ($1,$2,(date_trunc('month',now()) + interval '1 year')::date,100) RETURNING id`,
      [meter.id, id],
    );
    const [previous] = await db.query<{ id: string }[]>(
      'SELECT id FROM meter_readings WHERE "meterId"=$1 AND id<>$2 ORDER BY month DESC',
      [meter.id, readingId],
    );
    await req
      .delete(`/api/v1/staff/meter-readings/${previous.id}`)
      .set(headers)
      .expect(409);
    await req
      .delete(`/api/v1/staff/meter-readings/${readingId}`)
      .set(headers)
      .expect(200);
    expect(
      await db.query('SELECT id FROM meter_readings WHERE id=$1', [readingId]),
    ).toEqual([]);
  });

  it('可单独删除预订和工单，工单产生的应付随工单清理', async () => {
    enterFixture(app, headers);
    const { req, apartmentId } = await createPaidLease(app, headers);
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ apartmentId, roomNo: '102' });
    const bookings = '/api/v1/staff/bookings';
    const { body: booking } = await req
      .post(bookings)
      .set(headers)
      .send({
        requestId: randomUUID(),
        depositAmount: 100,
        depositMethod: 'CASH',
        contactName: '误录预订',
        phone: nextPhone(),
        roomId: room.id,
        checkInDate: startOfDay(businessToday())
          .add(2, 'day')
          .format('YYYY-MM-DD'),
      })
      .expect(201);
    await req.delete(`${bookings}/${booking.data.id}`).set(headers).expect(200);
    expect(
      await db.query('SELECT id FROM bookings WHERE id=$1', [booking.data.id]),
    ).toEqual([]);

    const orders = '/api/v1/staff/work-orders';
    const { body: order } = await req
      .post(orders)
      .set(headers)
      .send({
        apartmentId,
        roomIds: [room.id],
        type: 'REPAIR',
        description: '误录工单',
        affectsRental: false,
        expectedCompletionAt: startOfDay(businessToday())
          .add(2, 'day')
          .toISOString(),
      })
      .expect(201);
    const orderPath = `${orders}/${order.data.id}`;
    await req
      .post(`${orderPath}/complete`)
      .set(headers)
      .send({ cost: 20 })
      .expect(201);
    const { body: accepted } = await req
      .post(`${orderPath}/accept`)
      .set(headers)
      .expect(201);
    expect(accepted.data.expenseId).toEqual(expect.any(String));
    await req.delete(orderPath).set(headers).expect(200);
    expect(
      await db.query('SELECT id FROM expenses WHERE id=$1', [
        accepted.data.expenseId,
      ]),
    ).toEqual([]);
    expect(await db.getRepository(Room).existsBy({ id: room.id })).toBe(true);
  });
});
