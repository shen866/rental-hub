import { createTestApp, createUser, enterFixture } from './helpers';
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Room } from '../src/modules/apartments/entities/room.entity';
import { LeaseCharge } from '../src/modules/bills/entities/lease-charge.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { createPaidLease } from './paid-lease.fixture';

describe('租约列表', () => {
  let app: INestApplication;
  let headers: Record<string, string>;
  beforeAll(async () => {
    app = await createTestApp();
    ({ headers } = await createUser(app, 'owner'));
  });
  afterAll(() => app.close());

  it('对完整结果筛选起租日和编号，再按房间号自然顺序或签约时间倒序分页', async () => {
    enterFixture(app, headers);
    const today = startOfDay(businessDateStart());
    const older = await createPaidLease(app, headers, {
      startDate: today.subtract(2, 'month').format('YYYY-MM-DD'),
    });
    const recent = await createPaidLease(app, headers, {
      startDate: today.format('YYYY-MM-DD'),
    });
    const leases = app.get(DataSource).getRepository(Lease);
    const { ref, tenantId } = await leases.findOneByOrFail({ id: older.id });
    const rooms = app.get(DataSource).getRepository(Room);
    await rooms.update(
      { apartmentId: older.apartmentId, roomNo: '101' },
      { roomNo: 'A2' },
    );
    await rooms.update(
      { apartmentId: recent.apartmentId, roomNo: recent.roomNo },
      { roomNo: 'A10' },
    );
    const list = (query: Record<string, string | number>) =>
      recent.req
        .get('/api/v1/staff/leases')
        .set(headers)
        .query(query)
        .expect(200);

    const scoped = await list({ tenantId, pageSize: 1 });
    expect(scoped.body.data.total).toBe(1);
    expect(scoped.body.data.items[0].id).toBe(older.id);
    expect(scoped.body.data.items[0]).not.toHaveProperty('history');
    const history = await list({
      tenantId,
      includeHistory: 'true',
      pageSize: 1,
    });
    expect(history.body.data.items).toMatchObject([
      { id: older.id, history: [{ title: '签约', date: expect.any(String) }] },
    ]);

    for (const startPeriod of ['WEEK', 'MONTH']) {
      const { body } = await list({ startPeriod, pageSize: 1 });
      expect(body.data.total).toBe(1);
      expect(body.data.items[0].id).toBe(recent.id);
      expect((await list({ startPeriod, keyword: ref })).body.data.total).toBe(
        0,
      );
    }
    expect((await list({ keyword: ref })).body.data.items[0].id).toBe(older.id);
    expect(
      (await list({ sortBy: 'roomNo', pageSize: 1 })).body.data.items[0].id,
    ).toBe(older.id);
    expect(
      (await list({ sortBy: 'roomNo', pageSize: 1, page: 2 })).body.data
        .items[0].id,
    ).toBe(recent.id);
    expect(
      (await list({ sortBy: 'createdAt', pageSize: 1 })).body.data.items[0].id,
    ).toBe(recent.id);
    expect((await list({ pageSize: 1 })).body.data.items[0].id).toBe(recent.id);
  });

  it('工作台按当前会话统计房态、租约和待收整单', async () => {
    enterFixture(app, headers);
    const startDate = startOfDay(businessDateStart()).format('YYYY-MM-DD');
    const { req, apartmentId } = await createPaidLease(app, headers, {
      startDate,
      paymentAmount: 0,
    });

    const summary = () =>
      req.get('/api/v1/staff/dashboard/summary').set(headers);
    const { body } = await summary().expect(200);
    expect(body.data.rooms).toHaveLength(2);
    expect(body.data.rooms).toContainEqual({ status: 'OCCUPIED', count: 1 });
    expect(body.data.leases).toMatchObject([{ status: 'ACTIVE', count: 1 }]);
    expect(body.data.statements).toContainEqual({
      view: 'COLLECTIBLE',
      count: 1,
      amount: 2000,
    });
    const other = await createUser(app, 'owner');
    const paid = await req
      .get('/api/v1/staff/dashboard/summary')
      .set(other.headers)
      .query({ apartmentId })
      .expect(200);
    expect(paid.body.data.rooms).toEqual([]);
  });

  it.each([
    ['MONTHLY', 1127.5, 1000, 105.5],
    ['QUARTERLY', 390.5, 333.33, 35.17],
    ['YEARLY', 114.13, 83.33, 8.8],
  ] as const)(
    '将 %s 租金和每期附加费折月，仅加已生效的服务月费',
    async (rentCycle, expected, rent, sanitation) => {
      enterFixture(app, headers);
      const lease = await createPaidLease(app, headers, {
        rentCycle,
        fees: [{ name: '卫生费', amount: 105.5 }],
      });
      const today = startOfDay(businessDateStart());
      const active = {
        leaseId: lease.id,
        monthlyAmount: 22,
        nextMonth: 1,
        startDate: today.format('YYYY-MM-DD'),
      };
      await app
        .get(DataSource)
        .getRepository(LeaseCharge)
        .save([
          { ...active, name: '保洁' },
          {
            ...active,
            name: '预约服务',
            startDate: today.add(1, 'day').format('YYYY-MM-DD'),
          },
          { ...active, name: '已停服务', stopDate: today.format('YYYY-MM-DD') },
        ]);
      const { body } = await lease.req
        .get('/api/v1/staff/leases')
        .set(headers)
        .query({ apartmentId: lease.apartmentId })
        .expect(200);
      expect(body.data.items[0].monthlyFixedAmount).toBe(expected);
      expect(body.data.items[0].monthlyFixedItems).toEqual([
        { name: '租金', amount: rent },
        { name: '卫生费', amount: sanitation },
        { name: '保洁', amount: 22 },
      ]);
    },
  );
});
