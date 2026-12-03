import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { LeaseCharge } from '../src/modules/leases/entities/lease-charge.entity';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { createTestApp, createUser } from './helpers';
import { createPaidLease } from './paid-lease.fixture';

describe('租约列表', () => {
  let app: INestApplication;
  let headers: Record<string, string>;
  beforeAll(async () => {
    app = await createTestApp();
    ({ headers } = await createUser(app, 'owner'));
  });
  afterAll(() => app.close());

  it('对完整结果筛选起租日和编号，再按选定时间倒序分页', async () => {
    const today = startOfDay(businessDateStart());
    const older = await createPaidLease(app, headers, {
      startDate: today.subtract(2, 'month').format('YYYY-MM-DD'),
    });
    const recent = await createPaidLease(app, headers, {
      startDate: today.format('YYYY-MM-DD'),
    });
    const leases = app.get(DataSource).getRepository(Lease);
    const { ref } = await leases.findOneByOrFail({ id: older.id });
    await leases.update(older.id, { updatedAt: today.add(1, 'day').toDate() });
    const list = (query: Record<string, string | number>) =>
      recent.req
        .get('/api/v1/staff/leases')
        .set(headers)
        .query(query)
        .expect(200);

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
      (await list({ sortBy: 'updatedAt', pageSize: 1 })).body.data.items[0].id,
    ).toBe(older.id);
    expect(
      (await list({ sortBy: 'updatedAt', pageSize: 1, page: 2 })).body.data
        .items[0].id,
    ).toBe(recent.id);
    expect((await list({ pageSize: 1 })).body.data.items[0].id).toBe(recent.id);
  });

  it.each([
    ['MONTHLY', 1127.5],
    ['QUARTERLY', 390.5],
    ['YEARLY', 114.13],
  ] as const)(
    '将 %s 租金和每期附加费折月，仅加已生效的服务月费',
    async (rentCycle, expected) => {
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
    },
  );
});
