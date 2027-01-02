import { businessContext } from '../src/shared/database/business-context';
import {
  createApartment,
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
import { BillingEngineService } from '../src/modules/bills';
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

  // 对失败路径逐行核账，避免只比较笔数漏掉金额、归属或分摊的变化。
  async function snapshot() {
    const tables = [
      'apartments',
      'payment_refunds',
      'settlements',
      'rooms',
      'leases',
      'lease_charges',
      'tenants',
      'bills',
      'bill_statements',
      'payments',
      'deposits',
      'expenses',
      'disbursements',
      'landlord_deposits',
      'master_leases',
      'cash_request_ids',
      'bookings',
      'maintenance_work_orders',
      'work_order_rooms',
      'meter_readings',
      'payment_allocations',
      'deposit_transactions',
      'landlord_deposit_transactions',
      'checkouts',
      'lease_import_handovers',
      'meters',
      'room_operating_history',
    ];
    const rows: Record<string, unknown[]> = {};
    for (const table of tables) {
      rows[table] = await db.query(
        `SELECT * FROM "${table}" t ORDER BY to_jsonb(t)::text`,
      );
    }
    // HTTP 拒绝和异常另有失败审计，业务事务只能提交成功审计。
    rows.operation_audits = await db.query(
      `SELECT * FROM operation_audits WHERE "apartmentId"=$1 AND outcome='SUCCESS' ORDER BY id`,
      [businessContext.getStore()!.apartmentId],
    );
    return rows;
  }

  async function deletionCash(action: string, target: string) {
    const rows = await db.query<{ cash: Record<string, string> }[]>(
      `SELECT details->'cashImpact' AS cash FROM operation_audits WHERE action=$1 AND "targetId"=$2 AND outcome='SUCCESS'`,
      [action, target],
    );
    expect(rows).toHaveLength(1);
    return rows[0].cash;
  }

  it('已退款和已冲正的租约清理后仅保留分类金额，不保留经办备注', async () => {
    enterFixture(app, headers);
    const { req, id } = await createPaidLease(app, headers, {
      paymentAmount: 150.01,
    });
    const payments = db.getRepository(Payment);
    const first = await payments.findOneByOrFail({ leaseId: id });
    await req
      .post('/api/v1/staff/payments/' + first.id + '/refunds')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 10.02, method: 'CASH' })
      .expect(201);
    const requestId = randomUUID();
    await req
      .post('/api/v1/staff/leases/' + id + '/payments')
      .set(headers)
      .send({ requestId, amount: 25.99, method: 'CASH' })
      .expect(201);
    const second = await payments.findOneByOrFail({ leaseId: id, requestId });
    await req
      .post('/api/v1/staff/payments/' + second.id + '/reverse')
      .set(headers)
      .send({ note: '测试私密备注' })
      .expect(201);
    await req
      .delete('/api/v1/staff/leases/' + id)
      .set(headers)
      .expect(200);
    expect(await deletionCash('lease.delete', id)).toEqual({
      receipts: '176.00',
      refunds: '10.02',
      receiptReversals: '25.99',
    });
    expect(await payments.countBy({ leaseId: id })).toBe(0);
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
    const { req, id, apartmentId } = await createPaidLease(app, headers, {
      landlordDeposit: 600,
    });
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const next = await createPaidLease(app, headers);
    await db.getRepository(Lease).update(next.id, { transferFromLeaseId: id });
    const contractUrl = `/api/v1/staff/master-leases/${lease.masterLeaseId}`;
    const contract = await req.get(contractUrl).set(headers).expect(200);
    const landlordUrl = `/api/v1/staff/landlords/${contract.body.data.landlordId}`;

    const phone = nextPhone();
    await req.delete(landlordUrl).set(headers).expect(404);
    await req
      .patch(landlordUrl)
      .set(headers)
      .send({ name: '更新后的房东', phone })
      .expect(200);
    const landlord = await req.get(landlordUrl).set(headers).expect(200);
    expect(landlord.body.data).toMatchObject({
      name: '更新后的房东',
      phone,
      id: contract.body.data.landlordId,
    });
    expect(
      (await req.get(contractUrl).set(headers).expect(200)).body.data
        .landlordId,
    ).toBe(landlord.body.data.id);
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

    const other = await createApartment(app, headers);
    await other.run(() =>
      createPaidLease(app, other.headers, { currentApartment: true }),
    );
    const untouched = await other.run(snapshot);
    const [deposit] = await db.query<{ id: string }[]>(
      `SELECT id FROM expenses WHERE "masterLeaseId"=$1 AND source='DEPOSIT'`,
      [lease.masterLeaseId],
    );
    await req
      .post('/api/v1/staff/expenses/' + deposit.id + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 600, method: 'CASH' })
      .expect(201);
    const before = await snapshot();
    expect(before.leases).toHaveLength(2);
    for (const key of [
      'landlord_deposits',
      'landlord_deposit_transactions',
      'expenses',
      'disbursements',
      'leases',
      'payments',
    ]) {
      expect(before[key].length).toBeGreaterThan(0);
    }
    await req.delete(contractUrl).set(headers).expect(200);
    const after = await snapshot();
    for (const key of [
      'landlord_deposits',
      'landlord_deposit_transactions',
      'expenses',
      'disbursements',
      'leases',
      'payments',
      'deposits',
      'bills',
    ]) {
      expect(after[key]).toEqual([]);
    }
    expect(await other.run(snapshot)).toEqual(untouched);
    await req.get(contractUrl).set(headers).expect(404);
    await req.get(landlordUrl).set(headers).expect(200);
  });

  it('删除租客同时清除续租换房下游租约和来源预订', async () => {
    enterFixture(app, headers);
    const f = await createPaidLease(app, headers);
    const successor = await createPaidLease(app, headers);
    const other = await createApartment(app, headers);
    await other.run(() =>
      createPaidLease(app, other.headers, { currentApartment: true }),
    );
    const untouched = await other.run(snapshot);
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

    const before = await snapshot();
    for (const leaseId of [f.id, successor.id]) {
      await f.req
        .delete(`/api/v1/staff/leases/${leaseId}`)
        .set(headers)
        .expect(409);
      expect(await snapshot()).toEqual(before);
    }
    await f.req
      .delete(`/api/v1/staff/tenants/${original.tenantId}`)
      .set(headers)
      .expect(200);
    expect(await other.run(snapshot)).toEqual(untouched);
    expect(
      await deletionCash('tenant.delete', original.tenantId),
    ).not.toHaveProperty('bookingReceipts');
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
    const before = await snapshot();
    const audit = jest.spyOn(app.get(AuditService), 'record');
    try {
      audit.mockRejectedValueOnce(new Error('测试审计写入失败'));
      await req.delete(`/api/v1/staff/leases/${id}`).set(headers).expect(500);
      expect(await snapshot()).toEqual(before);
      expect(
        await db.query(
          'SELECT action FROM operation_audits WHERE outcome=\'FAILURE\' AND "targetId"=$1',
          [id],
        ),
      ).toEqual([{ action: 'DELETE /api/v1/staff/leases/:id' }]);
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
    const { req, path, id } = await createPaidLease(app, headers);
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

    const serviceBills = () =>
      db
        .getRepository(Bill)
        .findBy({ leaseId: id, name: '随首期租金出账的服务' });
    const before = await serviceBills();
    expect(before).toMatchObject([{ totalAmount: 25 }]);
    await req
      .post(path + '/recurring/' + billed.body.data.id + '/stop')
      .set(headers)
      .send({ stopDate: today })
      .expect(201);
    const next = await app
      .get(BillingEngineService)
      .billUpTo(id, { horizon: startOfDay(today).add(2, 'month').toDate() });
    expect(next.billIds.length).toBeGreaterThan(0);
    expect(await serviceBills()).toEqual(before);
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
    expect(await deletionCash('booking.delete', booking.data.id)).toEqual({
      bookingReceipts: '100.00',
    });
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
    const expenseId = accepted.data.expenseId;
    await req
      .post('/api/v1/staff/expenses/' + expenseId + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 20, method: 'CASH' })
      .expect(201);
    const payments = () =>
      db.query('SELECT amount FROM disbursements WHERE "expenseId"=$1', [
        expenseId,
      ]);
    expect(await payments()).toHaveLength(1);
    await req.delete(orderPath).set(headers).expect(200);
    expect(
      await db.query('SELECT id FROM expenses WHERE id=$1', [
        accepted.data.expenseId,
      ]),
    ).toEqual([]);
    expect(await payments()).toEqual([]);
    expect(await deletionCash('workOrder.delete', order.data.id)).toEqual({
      disbursements: '20.00',
    });
    expect(await db.getRepository(Room).existsBy({ id: room.id })).toBe(true);
  });

  it('批删 1、100 间逐间审计，101 间和跨栋混选整批拒绝且不动另一栋账款', async () => {
    const a = await createApartment(app, headers, '同名楼', '东');
    const b = await createApartment(app, headers, '同名楼', '西');
    const f = await a.run(() =>
      createPaidLease(app, a.headers, { currentApartment: true }),
    );
    await b.run(() =>
      createPaidLease(app, b.headers, { currentApartment: true }),
    );
    const rooms = db.getRepository(Room);
    const foreign = await b.run(() => rooms.findOneByOrFail({ roomNo: '101' }));
    const baseline = await b.run(snapshot);
    await a.run(async () => {
      await f.req
        .post('/api/v1/staff/apartments/' + a.id + '/rooms/batch')
        .set(a.headers)
        .send({
          rooms: Array.from({ length: 99 }, (_, i) => ({
            roomNo: String(103 + i),
          })),
        })
        .expect(201);
      const ids = (await rooms.find({ order: { roomNo: 'ASC' } })).map(
        (r) => r.id,
      );
      expect(ids).toHaveLength(101);
      const remove = (roomIds: string[]) =>
        f.req
          .post('/api/v1/staff/rooms/batch-delete')
          .set(a.headers)
          .send({ roomIds });
      const before = await snapshot();
      await remove(ids).expect(400);
      expect(await snapshot()).toEqual(before);
      await remove([ids[0], foreign.id]).expect(404);
      expect(await snapshot()).toEqual(before);
      await remove([ids[100]]).expect(200);
      expect(await rooms.count()).toBe(100);
      expect(await rooms.existsBy({ id: ids[100] })).toBe(false);
      expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(
        1,
      );
      const paid = await db
        .getRepository(Payment)
        .findOneByOrFail({ leaseId: f.id });
      await remove(ids.slice(0, 100)).expect(200);
      expect(await rooms.count({ withDeleted: true })).toBe(0);
      expect(await db.getRepository(Payment).countBy({ leaseId: f.id })).toBe(
        0,
      );
      const audits = await db.query<{ targetId: string }[]>(
        `SELECT "targetId" FROM operation_audits WHERE action='room.delete' AND "apartmentId"=$1`,
        [a.id],
      );
      expect(audits.map((row) => row.targetId).sort()).toEqual([...ids].sort());
      const batch = await db.query<
        { summary: string; cash: Record<string, string> | null }[]
      >(
        `SELECT details->>'summaryRoomId' AS summary,details->'cashImpact' AS cash FROM operation_audits WHERE action='room.delete' AND "apartmentId"=$1 AND details->>'roomCount'='100'`,
        [a.id],
      );
      expect(batch).toHaveLength(100);
      expect(new Set(batch.map((row) => row.summary))).toEqual(
        new Set([ids.slice(0, 100).sort()[0]]),
      );
      expect(batch.flatMap((row) => (row.cash ? [row.cash] : []))).toEqual([
        { receipts: paid.amount.toFixed(2) },
      ]);
    });
    expect(await b.run(snapshot)).toEqual(baseline);
  });

  it('第二间审计失败时还原第一间审计、分摊、租约与全部账务', async () => {
    enterFixture(app, headers);
    const { req, apartmentId } = await createPaidLease(app, headers);
    await req
      .post('/api/v1/staff/apartments/' + apartmentId + '/rooms/batch')
      .set(headers)
      .send({ rooms: [{ roomNo: '103' }] })
      .expect(201);
    const roomIds = (
      await db.getRepository(Room).find({ order: { roomNo: 'ASC' }, take: 2 })
    ).map((r) => r.id);
    const before = await snapshot();
    const service = app.get(AuditService);
    const record = service.record.bind(service);
    const audit = jest
      .spyOn(service, 'record')
      .mockImplementationOnce(record)
      .mockRejectedValueOnce(new Error('模拟第二间审计失败'));
    try {
      await req
        .post('/api/v1/staff/rooms/batch-delete')
        .set(headers)
        .send({ roomIds })
        .expect(500);
      expect(audit.mock.calls.map(([entry]) => entry.action)).toEqual([
        'room.delete',
        'room.delete',
        'POST /api/v1/staff/rooms/batch-delete',
      ]);
      expect(
        await db.query(
          `SELECT action FROM operation_audits WHERE "apartmentId"=$1 AND outcome='FAILURE' AND action='POST /api/v1/staff/rooms/batch-delete'`,
          [apartmentId],
        ),
      ).toEqual([{ action: 'POST /api/v1/staff/rooms/batch-delete' }]);
      expect(await snapshot()).toEqual(before);
    } finally {
      audit.mockRestore();
    }
  });

  it('无清理权限或跨栋操作所有单项删除接口均被拒绝，原始记录和账务不变', async () => {
    enterFixture(app, headers);
    const { req, id, apartmentId } = await createPaidLease(app, headers);
    const lease = await db.getRepository(Lease).findOneByOrFail({ id });
    const room = await db
      .getRepository(Room)
      .findOneByOrFail({ roomNo: '102' });
    const [{ reading }] = await db.query<{ reading: string }[]>(
      'SELECT id AS reading FROM meter_readings WHERE "leaseId"=$1 LIMIT 1',
      [id],
    );
    const [{ booking }] = await db.query<{ booking: string }[]>(
      `INSERT INTO bookings ("roomId","contactName") VALUES ($1,'预订') RETURNING id AS booking`,
      [room.id],
    );
    const order = await req
      .post('/api/v1/staff/work-orders')
      .set(headers)
      .send({
        type: 'REPAIR',
        apartmentId,
        roomIds: [room.id],
        description: '水管',
        affectsRental: false,
        expectedCompletionAt: startOfDay(businessToday())
          .add(3, 'day')
          .toISOString(),
      })
      .expect(201);
    const staff = await createMember(app, headers, 'administrator');
    const other = await createApartment(app, headers);
    const recurring = await req
      .post('/api/v1/staff/leases/' + id + '/charges/recurring')
      .set(headers)
      .send({
        name: '未开始服务',
        startDate: startOfDay(businessToday())
          .add(45, 'day')
          .format('YYYY-MM-DD'),
        monthlyAmount: 25,
      })
      .expect(201);
    const before = await snapshot();
    for (const path of [
      'leases/' + id + '/charges/recurring/' + recurring.body.data.id,
      'rooms/' + room.id,
      'leases/' + id,
      'tenants/' + lease.tenantId,
      'master-leases/' + lease.masterLeaseId,
      'work-orders/' + order.body.data.id,
      'bookings/' + booking,
      'meter-readings/' + reading,
    ]) {
      await req
        .delete('/api/v1/staff/' + path)
        .set(staff.headers)
        .expect(403);
      await req
        .delete('/api/v1/staff/' + path)
        .set(other.headers)
        .expect(404);
    }
    expect(await snapshot()).toEqual(before);
  });

  it('删除房间清除专属工单及其已付支出，共用工单仍限制剩余房间', async () => {
    enterFixture(app, headers);
    const { req, apartmentId } = await createPaidLease(app, headers);
    const [one, two] = await db
      .getRepository(Room)
      .find({ order: { roomNo: 'ASC' } });
    const create = async (roomIds: string[]) => {
      const res = await req
        .post('/api/v1/staff/work-orders')
        .set(headers)
        .send({
          apartmentId,
          roomIds,
          type: 'REPAIR',
          description: '水管',
          affectsRental: true,
          expectedCompletionAt: startOfDay(businessToday())
            .add(3, 'day')
            .toISOString(),
        })
        .expect(201);
      return res.body.data.id as string;
    };
    const available = async () => {
      const result = await req
        .get('/api/v1/staff/rooms/options')
        .set(headers)
        .query({
          apartmentId,
          status: 'VACANT',
          availableFrom: businessToday(),
          availableTo: startOfDay(businessToday())
            .add(30, 'day')
            .format('YYYY-MM-DD'),
        })
        .expect(200);
      return (result.body.data.items as { id: string }[]).map(
        (room) => room.id,
      );
    };
    const only = await create([one.id]);
    const path = '/api/v1/staff/work-orders/' + only;
    await req
      .post(path + '/complete')
      .set(headers)
      .send({ cost: 20 })
      .expect(201);
    const { body } = await req
      .post(path + '/accept')
      .set(headers)
      .expect(201);
    const expense = body.data.expenseId;
    await req
      .post('/api/v1/staff/expenses/' + expense + '/pay')
      .set(headers)
      .send({ requestId: randomUUID(), amount: 20, method: 'CASH' })
      .expect(201);
    expect(await available()).toEqual([two.id]);
    const shared = await create([one.id, two.id]);
    await req
      .delete('/api/v1/staff/rooms/' + one.id)
      .set(headers)
      .expect(200);
    expect(
      await db.query('SELECT id,"affectsRental" FROM maintenance_work_orders'),
    ).toEqual([{ id: shared, affectsRental: true }]);
    expect(
      await db.query('SELECT "workOrderId","roomId" FROM work_order_rooms'),
    ).toEqual([{ workOrderId: shared, roomId: two.id }]);
    expect(
      await db.query('SELECT id FROM expenses WHERE id=$1', [expense]),
    ).toEqual([]);
    expect(
      await db.query('SELECT id FROM disbursements WHERE "expenseId"=$1', [
        expense,
      ]),
    ).toEqual([]);
    expect(await available()).toEqual([]);
    const other = await create([two.id]);
    await req
      .delete('/api/v1/staff/work-orders/' + shared)
      .set(headers)
      .expect(200);
    expect(await available()).toEqual([]);
    await req
      .delete('/api/v1/staff/work-orders/' + other)
      .set(headers)
      .expect(200);
    expect(await available()).toEqual([two.id]);
    expect(
      Number(
        (await db.getRepository(Room).findOneByOrFail({ id: two.id }))
          .shareRatio,
      ),
    ).toBe(1);
  });

  it.each(['出账', '结算', '导入交接'])(
    '最新分表读数已用于%s时拒绝删除并保留原账',
    async (kind) => {
      enterFixture(app, headers);
      const { req, id } = await createPaidLease(app, headers);
      const [row] = await db.query<{ id: string }[]>(
        `SELECT r.id FROM meter_readings r JOIN meters m ON m.id=r."meterId"
      WHERE r."leaseId"=$1 AND m.type='WATER' ORDER BY r.month DESC LIMIT 1`,
        [id],
      );
      if (kind === '出账') {
        await db.query(
          `INSERT INTO bills("leaseId",ref,name,category,"meterType","billingCycleStart","billingDate","periodStart","periodEnd","dueDate","totalAmount","confirmedAmount","paidAmount",status,confirmation)
        SELECT $1,$2,'水费','UTILITY','WATER',month,month,month,month+30,month,20,20,0,'UNPAID','CONFIRMED' FROM meter_readings WHERE id=$3`,
          [id, randomUUID(), row.id],
        );
      } else if (kind === '结算') {
        await db.query(
          `INSERT INTO checkouts(id,"leaseId",status,"terminateDate") VALUES ($1,$2,'SETTLED',CURRENT_DATE)`,
          [randomUUID(), id],
        );
      } else {
        const batch = randomUUID();
        await db.query(
          `INSERT INTO import_batches(id,"fileName") VALUES ($1,'交接.xlsx')`,
          [batch],
        );
        await db.query(
          'INSERT INTO lease_import_cutoffs("batchId","cutoffDate") VALUES ($1,CURRENT_DATE)',
          [batch],
        );
        await db.query(
          'INSERT INTO lease_import_handovers("leaseId","batchId","waterReadingId") VALUES ($1,$2,$3)',
          [id, batch, row.id],
        );
      }
      const before = await snapshot();
      await req
        .delete('/api/v1/staff/meter-readings/' + row.id)
        .set(headers)
        .expect(409);
      expect(await snapshot()).toEqual(before);
    },
  );
});
