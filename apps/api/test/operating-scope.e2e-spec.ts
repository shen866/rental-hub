import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApartmentPair } from './apartment-pair.fixture';
import { createMember, createUser } from './helpers';
import { OperatingScopeService } from '../src/modules/operating-scope';
import { businessContext } from '../src/shared/database/business-context';
import { User } from '../src/modules/identity/entities/user.entity';

describe('公寓组合与凭证绑定', () => {
  let pair: Awaited<ReturnType<typeof createApartmentPair>>;
  beforeAll(async () => {
    pair = await createApartmentPair();
  });
  afterAll(async () => {
    await pair?.app.close();
  });
  const api = () => request(pair.app.getHttpServer());
  const base = '/api/v1/staff/';
  const resolve = (input: object, headers = pair.owner.headers) =>
    api()
      .post(base + 'auth/operating-scope/resolve')
      .set(headers)
      .send({ permission: 'room:view', ...input });
  const group = async (apartmentIds: string[]) =>
    (
      await api()
        .post(base + 'auth/apartment-groups')
        .set(pair.owner.headers)
        .send({ name: randomUUID(), apartmentIds })
        .expect(201)
    ).body.data.id as string;

  it('区分全部、组合、单公寓、空筛选并拒绝越界及无效输入', async () => {
    const { app, a, b, owner } = pair;
    const all = { type: 'ALL' };
    const selected = { type: 'GROUP', id: await group([a.id]) };
    const single = { type: 'APARTMENT', id: b.id };
    const other = await createUser(app);
    const snapshot = (await resolve(all).expect(200)).body.data;
    expect(snapshot.accountId).toBe(owner.userId);
    expect(snapshot.apartments).toHaveLength(2);
    expect(snapshot.apartments[0]).not.toHaveProperty('context');
    expect(snapshot.apartments[0]).not.toHaveProperty('apartmentToken');
    expect((await resolve(selected).expect(200)).body.data).toMatchObject({
      groupVersion: 1,
      apartments: [{ apartmentId: a.id, address: '甲路' }],
    });
    expect(
      (await resolve(single).expect(200)).body.data.apartments,
    ).toMatchObject([{ apartmentId: b.id, address: '乙路' }]);
    expect(
      (await resolve({ ...all, apartmentIds: [a.id] }).expect(200)).body.data
        .apartments,
    ).toMatchObject([{ apartmentId: a.id }]);
    expect(
      (await resolve({ ...all, apartmentIds: [] }).expect(200)).body.data
        .apartments,
    ).toEqual([]);
    expect(
      (await resolve({ type: 'GROUP', id: await group([]) }).expect(200)).body
        .data.apartments,
    ).toEqual([]);
    await resolve(selected, other.headers).expect(404);
    await resolve(single, other.headers).expect(404);
    await resolve(all, a.headers).expect(403);
    await resolve({ ...selected, apartmentIds: [a.id, b.id] }).expect(403);
    for (const input of [
      { type: 'GROUP' },
      { type: 'OTHER' },
      { ...all, id: a.id },
      { ...all, permission: '*' },
      { ...all, apartmentIds: null },
      { ...all, apartmentIds: [a.id, a.id.toUpperCase()] },
    ])
      await resolve(input).expect(400);
  });

  it('同一账号逐寓收窄权限，撤权后旧上下文在事务中失效', async () => {
    const { app, a, b, db } = pair;
    const member = await createMember(app, a.headers, ['bill:view']);
    const account = { Authorization: 'Bearer ' + member.token };
    await db.query(
      `WITH m AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id),
      r AS (INSERT INTO apartment_roles ("apartmentId",code,name,permissions,system) VALUES ($1,$3,$3,ARRAY['room:view'],false) RETURNING id)
      INSERT INTO apartment_member_roles SELECT $1,m.id,r.id,true FROM m,r`,
      [b.id, member.userId, randomUUID()],
    );
    const all = { type: 'ALL' } as const;
    expect(
      (await resolve(all, account).expect(200)).body.data.apartments,
    ).toMatchObject([{ apartmentId: b.id, address: '乙路' }]);
    expect(
      (await resolve({ ...all, permission: 'bill:view' }, account).expect(200))
        .body.data.apartments,
    ).toMatchObject([{ apartmentId: a.id }]);
    await resolve({ ...all, apartmentIds: [a.id] }, account).expect(403);
    const user = Object.assign(new User(), {
      id: member.userId,
      loginId: member.loginId,
      sessionVersion: 0,
    });
    const {
      scopes: [scope],
    } = await app.get(OperatingScopeService).resolve(user, all, 'bill:view');
    await db.query(
      'UPDATE apartment_members SET "disabledAt"=now(),"sessionVersion"="sessionVersion"+1 WHERE id=$1',
      [scope.membershipId],
    );
    expect(
      (await resolve({ ...all, permission: 'bill:view' }, account).expect(200))
        .body.data.apartments,
    ).toEqual([]);
    await db.query(
      'UPDATE apartment_members SET "disabledAt"=NULL WHERE id=$1',
      [scope.membershipId],
    );
    await expect(
      businessContext.run(scope.context, () =>
        db.query('SELECT id FROM rooms'),
      ),
    ).rejects.toMatchObject({ status: 401 });
    await api()
      .get(base + 'bills')
      .set(member.headers)
      .expect(401);
    expect(
      (await resolve({ ...all, permission: 'bill:view' }, account).expect(200))
        .body.data.apartments,
    ).toHaveLength(1);
  });

  it('同房号并发查询在事务中隔离，目标不符时写入前拒绝', async () => {
    const { app, db, owner, a, b } = pair;
    const add = (target: typeof a, id: string) =>
      api()
        .post(base + 'apartments/' + target.id + '/rooms/batch')
        .set(target.headers)
        .set('X-Target-Apartment-Id', id)
        .send({ rooms: [{ roomNo: '301' }] });
    await add(a, b.id).expect(403);
    const snapshot = (
      await resolve({ type: 'APARTMENT', id: a.id }).expect(200)
    ).body.data.apartments[0];
    const stamp = [
      snapshot.membershipId,
      snapshot.memberVersion,
      snapshot.accessVersion,
    ].join('/');
    await add(a, a.id)
      .set('X-Target-Authorization', stamp + '0')
      .expect(401);
    await Promise.all([
      add(a, a.id).set('X-Target-Authorization', stamp).expect(201),
      add(b, b.id).expect(201),
    ]);
    const user = Object.assign(new User(), {
      id: owner.userId,
      loginId: owner.loginId,
      sessionVersion: 0,
    });
    const { scopes } = await app
      .get(OperatingScopeService)
      .resolve(user, { type: 'ALL' }, 'room:view');
    expect(scopes).toHaveLength(2);
    await Promise.all(
      scopes.map(async (scope) => {
        const rooms = await businessContext.run(scope.context, () =>
          db.query('SELECT "apartmentId","roomNo" FROM rooms'),
        );
        expect(rooms).toEqual([
          { apartmentId: scope.apartmentId, roomNo: '301' },
        ]);
      }),
    );
  });
});
