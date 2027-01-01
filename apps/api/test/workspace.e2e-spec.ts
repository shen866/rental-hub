import request from 'supertest';
import { createApartmentPair } from './apartment-pair.fixture';
import { createApartment, createMember, createUser } from './helpers';
import { createPaidLease } from './paid-lease.fixture';
import { StatementDataService } from '../src/modules/bills';
import { businessContext } from '../src/shared/database/business-context';
import { businessToday } from '../src/common/utils/date.util';

describe('跨公寓经营查询', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  const base = '/api/v1/staff/';
  const api = () => request(pair.app.getHttpServer());
  const post = (
    kind: string,
    query: object = {},
    headers = pair.owner.headers,
  ) =>
    api()
      .post(base + 'auth/workspace/' + kind)
      .set(headers)
      .send({ type: 'ALL', ...query });
  beforeAll(async () => {
    pair = await createApartmentPair();
    for (const a of [pair.a, pair.b]) {
      await a.run(() =>
        createPaidLease(pair.app, a.headers, {
          currentApartment: true,
          startDate: businessToday(),
          paymentAmount: a === pair.a ? 101.23 : 0,
        }),
      );
    }
  });
  afterAll(async () => {
    await pair?.app.close();
  });

  it('租约按自然房号及签约时间跨栋翻页，起租条件与分页游标绑定', async () => {
    const { a, b, db } = pair;
    async function rename(apt: typeof a, roomNo: string) {
      await apt.run(() =>
        db.query(
          'UPDATE rooms SET "roomNo"=$1 WHERE id IN (SELECT "roomId" FROM leases)',
          [roomNo],
        ),
      );
    }
    try {
      await rename(a, '10');
      await rename(b, '2');
      const filters = {
        view: 'ALL',
        startPeriod: 'WEEK',
        sortBy: 'ROOM',
        limit: 1,
      };
      const first = (await post('leases', filters).expect(200)).body.data;
      expect(first.items).toMatchObject([{ roomNo: '2' }]);
      expect(first.total).toBe(2);
      const second = (
        await post('leases', { ...filters, cursor: first.nextCursor }).expect(
          200,
        )
      ).body.data;
      expect(second.items).toMatchObject([{ roomNo: '10' }]);
      await post('leases', {
        ...filters,
        sortBy: 'SIGNED',
        cursor: first.nextCursor,
      }).expect(409);
      const signed = (
        await post('leases', {
          view: 'ALL',
          sortBy: 'SIGNED',
          startPeriod: 'MONTH',
        }).expect(200)
      ).body.data;
      expect(signed.items).toMatchObject([
        { apartmentId: b.id },
        { apartmentId: a.id },
      ]);
    } finally {
      await rename(a, '101');
      await rename(b, '101');
    }
  });

  it('完整手机号仅命中获授权的租约，不向列表返回手机号', async () => {
    const { a, b, app, db } = pair;
    const [{ phone }] = await a.run(() =>
      db.query<{ phone: string }[]>(
        'SELECT t.phone FROM leases l JOIN tenants t ON t.id=l."tenantId" WHERE t.phone IS NOT NULL LIMIT 1',
      ),
    );
    expect(phone).toBeTruthy();
    const filter = { keyword: phone, view: 'ALL' };
    const result = (await post('leases', filter).expect(200)).body.data;
    expect(result.items).toMatchObject([{ apartmentId: a.id }]);
    expect(result.items[0]).not.toHaveProperty('phone');
    const viewer = await createMember(app, b.headers, ['lease:view']);
    const denied = (
      await post('leases', filter, {
        Authorization: 'Bearer ' + viewer.token,
      }).expect(200)
    ).body.data;
    expect(denied.items).toEqual([]);
  });

  it('押金台账区分持有与实际待收，普通租约列表和无押金权限的岗位不返回押金数据', async () => {
    const { app, b } = pair;
    const filter = { apartmentIds: [b.id] };
    const ledger = (
      await post('leases', { ...filter, view: 'DEPOSITS' }).expect(200)
    ).body.data;
    expect(ledger.items).toMatchObject([
      {
        apartmentId: b.id,
        depositAmount: 1000,
        depositDueAmount: 1000,
        roomBalance: 0,
      },
    ]);
    const normal = (await post('leases', filter).expect(200)).body.data;
    for (const key of ['depositAmount', 'depositDueAmount', 'roomBalance'])
      expect(normal.items[0]).not.toHaveProperty(key);
    const viewer = await createMember(app, b.headers, ['lease:view']);
    const limited = (
      await post(
        'leases',
        { view: 'DEPOSITS' },
        { Authorization: 'Bearer ' + viewer.token },
      ).expect(200)
    ).body.data;
    expect(limited.items).toEqual([]);
  });

  it('同名同房号同日起租，摘要和整单余额与单公寓一致', async () => {
    const { a, b } = pair;
    const summary = (await post('summary').expect(200)).body.data;
    expect(summary).toMatchObject({
      scopeCount: 2,
      partial: false,
      rooms: 4,
      vacant: 2,
      occupiedRooms: 2,
      occupiedLeases: 2,
      apartments: expect.arrayContaining([
        expect.objectContaining({
          apartmentId: a.id,
          address: '甲路',
          status: 'OPERATING',
          occupiedRooms: 1,
        }),
        expect.objectContaining({
          apartmentId: b.id,
          address: '乙路',
          status: 'OPERATING',
          occupiedRooms: 1,
        }),
      ]),
    });
    const singles = await Promise.all(
      [a, b].map(
        async (apartment) =>
          (
            await api()
              .get(base + 'bills/statements')
              .set(apartment.headers)
              .query({ view: 'COLLECTIBLE' })
              .expect(200)
          ).body.data.items,
      ),
    );
    const statements = (await post('statements').expect(200)).body.data;
    expect(statements.total).toBeGreaterThanOrEqual(2);
    expect(statements.total).toBe(summary.collectibleCount);
    expect(statements.collectibleAmount).toBe(summary.collectibleAmount);
    expect(statements.collectibleAmount).toBeCloseTo(
      singles.flat().reduce((n, s) => n + s.collectibleAmount, 0),
      2,
    );
    for (const row of singles.flat()) {
      expect(row.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(statements.items).toContainEqual(
        expect.objectContaining({
          id: row.id,
          dueDate: row.dueDate,
          collectibleAmount: row.collectibleAmount,
          paidAmount: row.paidAmount,
          totalAmount: row.totalAmount,
        }),
      );
    }
    const filter = {
      apartmentIds: [a.id],
      keyword: '101',
      billingMonth: businessToday().slice(0, 7),
    };
    const one = (await post('summary', filter).expect(200)).body.data;
    const list = (await post('statements', filter).expect(200)).body.data;
    expect(one.collectibleCount).toBeGreaterThan(0);
    expect(list).toMatchObject({
      total: one.collectibleCount,
      collectibleAmount: one.collectibleAmount,
    });
    expect(
      (await post('rooms', { vacantOnly: true }).expect(200)).body.data.total,
    ).toBe(summary.vacant);
    expect(
      (await post('leases', { view: 'EXPIRING' }).expect(200)).body.data.total,
    ).toBe(summary.expiring);
    expect(
      (await post('rooms', { apartmentIds: [] }).expect(200)).body.data,
    ).toMatchObject({ total: 0, items: [], partial: false });
    expect(
      (await post('rooms', { type: 'APARTMENT', id: b.id }).expect(200)).body
        .data.items,
    ).toMatchObject([
      { roomNo: '101', days: [{ occupancy: 'OCCUPIED' }] },
      { roomNo: '102', days: [{ occupancy: 'VACANT' }] },
    ]);
  });

  it('筹备公寓已建房但未接管时不计入在租', async () => {
    const { app } = pair;
    const owner = await createUser(app, 'creator');
    const a = await createApartment(app, owner.headers);
    await request(app.getHttpServer())
      .post(base + 'apartments/' + a.id + '/rooms/batch')
      .set(a.headers)
      .send({ rooms: [{ roomNo: '101' }] })
      .expect(201);
    const result = await request(app.getHttpServer())
      .post(base + 'auth/workspace/summary')
      .set(owner.headers)
      .send({ type: 'APARTMENT', id: a.id })
      .expect(200);
    expect(result.body.data).toMatchObject({
      rooms: 1,
      occupiedRooms: 0,
      apartments: [{ status: 'PREPARING', occupiedRooms: 0 }],
    });
  });

  it.each(['rooms', 'leases', 'statements'])(
    '%s 单条翻页不重复不遗漏，变化的筛选和游标不可混用',
    async (kind) => {
      const full = (await post(kind).expect(200)).body.data;
      const rows: { id?: string; roomId?: string }[] = [];
      let cursor: string | undefined;
      do {
        const page = (await post(kind, { limit: 1, cursor }).expect(200)).body
          .data;
        expect(page.total).toBe(full.total);
        expect(page.items).toHaveLength(1);
        rows.push(...page.items);
        expect(rows.length).toBeLessThanOrEqual(full.total);
        cursor = page.nextCursor;
        if (rows.length === 1) {
          expect(cursor).toBeTruthy();
          await post(kind, { cursor, keyword: '101' }).expect(409);
          await post(kind, { cursor: 'invalid' }).expect(400);
        }
      } while (cursor);
      expect(rows).toEqual(full.items);
      expect(new Set(rows.map((r) => r.id ?? r.roomId)).size).toBe(full.total);
    },
  );

  it('按权限缩小范围，拒绝他人组合、越界筛选、公寓凭证及版本变化后的翻页', async () => {
    const { a, b, owner, app } = pair;
    const other = await createUser(app);
    const user = await createMember(app, a.headers, ['bill:view']);
    const headers = { Authorization: 'Bearer ' + user.token };
    const summary = (await post('summary', {}, headers).expect(200)).body.data;
    expect(summary).toMatchObject({
      roomScopeCount: 0,
      leaseScopeCount: 0,
      billScopeCount: 1,
    });
    for (const field of ['rooms', 'occupiedRooms', 'address', 'status'])
      expect(summary.apartments[0]).not.toHaveProperty(field);
    expect((await post('rooms', {}, headers).expect(200)).body.data.total).toBe(
      0,
    );
    await post('statements', { apartmentIds: [b.id] }, headers).expect(403);
    await post('summary', {}, a.headers).expect(403);
    const path = base + 'auth/apartment-groups';
    const { id } = (
      await api()
        .post(path)
        .set(owner.headers)
        .send({ name: '测试', apartmentIds: [a.id, b.id] })
        .expect(201)
    ).body.data;
    const query = { type: 'GROUP', id, limit: 1 };
    await post('leases', query, other.headers).expect(404);
    const { nextCursor } = (await post('leases', query).expect(200)).body.data;
    await api()
      .put(path + '/' + id + '/items')
      .set(owner.headers)
      .send({ version: 1, apartmentIds: [a.id] })
      .expect(200);
    await post('leases', { ...query, cursor: nextCursor }).expect(409);
    expect((await post('leases', query).expect(200)).body.data.total).toBe(1);
    await post('leases', { ...query, apartmentIds: [b.id] }).expect(403);
  });

  it('停用后旧游标失效，重新查询不返回已停用公寓，恢复后原游标仍失效', async () => {
    const { db, b } = pair;
    const before = (await post('rooms', { limit: 1 }).expect(200)).body.data;
    const setAccess = (suspended: boolean) =>
      db.query(
        'UPDATE apartment_access SET suspended=$1,"accessVersion"="accessVersion"+1 WHERE "apartmentId"=$2',
        [suspended, b.id],
      );
    await setAccess(true);
    try {
      await post('rooms', { cursor: before.nextCursor }).expect(409);
      expect((await post('rooms').expect(200)).body.data).toMatchObject({
        scopeCount: 1,
        total: 2,
      });
    } finally {
      await setAccess(false);
    }
    await post('rooms', { cursor: before.nextCursor }).expect(409);
    await post('leases', { cursor: before.nextCursor }).expect(409);
    for (const limit of [null, 0, 101])
      await post('rooms', { limit }).expect(400);
    await post('statements', { view: 'BAD' }).expect(400);
    await post('summary', { billingMonth: '2026-13' }).expect(400);
  });

  it('单寓失败仅返回标明范围的部分合计，完整对账返回 503 并可重试', async () => {
    const { app, a, b } = pair;
    const service = app.get(StatementDataService);
    const read = service.window.bind(service);
    const one = (await post('statements', { apartmentIds: [a.id] }).expect(200))
      .body.data;
    const first = (await post('statements', { limit: 1 }).expect(200)).body
      .data;
    const stub = jest.spyOn(service, 'window').mockImplementation((...args) => {
      if (businessContext.getStore()?.apartmentId === b.id)
        throw new Error('测试单寓暂不可用');
      return read(...args);
    });
    try {
      for (const kind of ['summary', 'statements']) {
        const part = (await post(kind).expect(200)).body.data;
        expect(part).toMatchObject({
          partial: true,
          failedApartmentIds: [b.id],
          collectibleAmount: one.collectibleAmount,
        });
        expect(part.nextCursor).toBeUndefined();
        await post(kind, { requireComplete: true }).expect(503);
      }
      await post('statements', { cursor: first.nextCursor }).expect(503);
    } finally {
      stub.mockRestore();
    }
    expect(
      (await post('statements', { requireComplete: true }).expect(200)).body
        .data,
    ).toMatchObject({
      partial: false,
      collectibleAmount: first.collectibleAmount,
    });
  });
});
