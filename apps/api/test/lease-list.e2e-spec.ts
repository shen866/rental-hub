import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessDateStart, startOfDay } from '../src/common/utils/date.util';
import { Lease } from '../src/modules/leases/entities/lease.entity';
import { createTestApp, createUser } from './helpers';
import { createPaidLease } from './paid-lease.fixture';

describe('租约列表', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('对完整结果筛选起租日和编号，再按选定时间倒序分页', async () => {
    const { headers } = await createUser(app, 'owner');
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
});
