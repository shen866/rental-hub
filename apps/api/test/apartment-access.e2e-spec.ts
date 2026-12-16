import {
  initializeApartmentAccess,
  syncApartmentRoles,
} from '../src/modules/identity/apartment-access';
import { ApartmentSessionService } from '../src/modules/identity/apartment-session.service';
import { ApartmentRoomsService } from '../src/modules/rental-properties/apartment-rooms.service';
import { bindApartment } from '../src/shared/database/apartment-context';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { useApartmentRuntime } from './postgres.setup';
import { createTestApp } from './helpers';

describe('平台、账号与公寓授权', () => {
  let app: INestApplication;
  const password = 'ApartmentPass123';
  const auth = '/api/v1/staff/auth';
  const platform = '/api/v1/platform';
  const admin = '/api/v1/staff/apartment-admin';
  const client = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: 'Bearer ' + token });
  const login = async (account: string) =>
    bearer(
      (
        await client()
          .post(auth + '/login')
          .send({ account, password })
          .expect(201)
      ).body.data.accessToken,
    );
  beforeAll(async () => {
    await useApartmentRuntime();
    app = await createTestApp(false);
    await client()
      .post('/api/v1/setup')
      .send({
        account: 'root',
        username: '平台',
        password,
        confirmPassword: password,
      })
      .expect(201);
  });
  afterAll(async () => {
    delete process.env.APARTMENT_MODE;
    await app?.close();
  });

  /** 验证同名公寓、同账号多身份、撤权、停用及重入。 */
  it('平台无业务权限，成员和设置各自独立', async () => {
    const root = await login('root');
    const rootId = (
      await client()
        .get(auth + '/access')
        .set(root)
        .expect(200)
    ).body.data.id;
    const grant = (id: string, permission: string, enabled: boolean) =>
      client()
        .put(platform + '/users/' + id + '/grants')
        .set(root)
        .send({ permission, enabled, reason: '测试授权' });
    await grant(rootId, 'admin', false).expect(409);
    await client().get('/api/v1/staff/users').set(root).expect(403);
    await client()
      .get(admin + '/settings')
      .set(root)
      .expect(401);
    const input = {
      name: '同名',
      address: '甲路',
      defaultWaterUnitPrice: 4.6,
      requestId: randomUUID(),
    };
    const create = (data: typeof input) =>
      client()
        .post(auth + '/apartments')
        .set(root)
        .send(data);
    await create(input).expect(403);
    await grant(rootId, 'create', true).expect(200);
    const a = (await create(input).expect(201)).body.data.apartmentId;
    expect((await create(input).expect(201)).body.data.apartmentId).toBe(a);
    await create({ ...input, address: '不同' }).expect(409);
    await create({ ...input, defaultWaterUnitPrice: 5 }).expect(409);
    const b = (
      await create({
        ...input,
        requestId: randomUUID(),
        address: '乙路',
      }).expect(201)
    ).body.data.apartmentId;
    const race = { ...input, requestId: randomUUID() };
    const [provisioned] = await Promise.all([
      create(race),
      grant(rootId, 'create', false).expect(200),
    ]);
    expect([201, 403]).toContain(provisioned.status);
    await create({ ...race, requestId: randomUUID() }).expect(403);
    expect(
      await app
        .get(DataSource)
        .query('SELECT 1 FROM apartment_access WHERE "requestId"=$1', [
          race.requestId,
        ]),
    ).toHaveLength(provisioned.status === 201 ? 1 : 0);
    const enter = async (
      headers: ReturnType<typeof bearer>,
      apartmentId: string,
    ) =>
      bearer(
        (
          await client()
            .post(auth + '/apartment-session')
            .set(headers)
            .send({ apartmentId })
            .expect(201)
        ).body.data.apartmentToken,
      );
    const first = await enter(root, a),
      second = await enter(root, b);
    await client()
      .get(platform + '/users')
      .set(first)
      .expect(403);
    await client().get('/api/v1/staff/bills').set(first).expect(200);
    const settings = {
      billingLeadDays: 5,
      meterReadingReminderDays: 0,
      skipWorkOrderAcceptance: true,
    };
    await client()
      .patch(admin + '/settings')
      .set(first)
      .send(settings)
      .expect(200);
    expect(
      (
        await client()
          .get(admin + '/settings')
          .set(second)
          .expect(200)
      ).body.data.billingLeadDays,
    ).toBe(7);
    const rooms = admin + '/rooms';
    const roomPath = (id: string) =>
      '/api/v1/staff/apartments/' + id + '/rooms';
    const addRoom = (headers: ReturnType<typeof bearer>, id: string) =>
      client().post(roomPath(id)).set(headers).send({ roomNo: '301' });
    await addRoom(first, b).expect(404);
    await addRoom(root, a).expect(401);
    const ra = (await addRoom(first, a).expect(201)).body.data;
    const rb = (await addRoom(second, b).expect(201)).body.data;
    expect(ra.id).not.toBe(rb.id);
    await client().get(rooms).set(root).expect(401);
    for (const [headers, own, other] of [
      [first, ra, rb],
      [second, rb, ra],
    ] as const) {
      expect(
        (
          await client()
            .get(rooms + '?keyword=301')
            .set(headers)
            .expect(200)
        ).body.data,
      ).toMatchObject({ items: [own], total: 1 });
      await client()
        .get(rooms + '/' + other.id)
        .set(headers)
        .expect(404);
    }
    const rent = (...ids: string[]) =>
      client()
        .patch(roomPath(a) + '/rents')
        .set(first)
        .send({ rooms: ids.map((id) => ({ id, targetRent: 1200 })) });
    await rent(ra.id, rb.id).expect(404);
    expect(
      (
        await client()
          .get(rooms + '/' + ra.id)
          .set(first)
          .expect(200)
      ).body.data,
    ).toEqual(ra);
    await rent(ra.id).expect(200);
    expect(
      (
        await client()
          .get(rooms + '/' + ra.id)
          .set(first)
      ).body.data.targetRent,
    ).toBe(1200);
    await verifySettingsScope(app.get(DataSource), a, b);
    const account = 'member';
    const token = (
      await client()
        .post(platform + '/users')
        .set(root)
        .send({ account, username: '乙' })
        .expect(201)
    ).body.data.token;
    const activate = () =>
      client()
        .post(auth + '/activate')
        .send({ token, newPassword: password });
    await activate().expect(201);
    await activate().expect(400);
    const member = await login(account);
    await client()
      .get(platform + '/users')
      .set(member)
      .expect(403);
    const getTeam = async (headers: ReturnType<typeof bearer>) =>
      (
        await client()
          .get(admin + '/team')
          .set(headers)
          .expect(200)
      ).body.data;
    const role = async (headers: ReturnType<typeof bearer>, code: string) =>
      (await getTeam(headers)).roles.find(
        (r: { code: string }) => r.code === code,
      ).id;
    const invite = (headers: ReturnType<typeof bearer>, roleId: string) =>
      client()
        .post(admin + '/invitations')
        .set(headers)
        .send({ account, roleId });
    await invite(first, await role(second, 'partner')).expect(400);
    await client()
      .post(admin + '/roles')
      .set(first)
      .send({ name: '查房', permissions: ['room:view'] })
      .expect(201);
    const custom = (await getTeam(first)).roles.find(
      (r: { name: string }) => r.name === '查房',
    ).id;
    await client()
      .delete(admin + '/roles/' + custom)
      .set(second)
      .expect(404);
    const issueForMember = async () => {
      const { token } = (await invite(first, custom).expect(201)).body.data;
      const invitationId = (await getTeam(first)).invitations[0].id;
      return { token, invitationId };
    };
    const redeem = (
      data: { token: string; invitationId: string },
      headers = member,
    ) =>
      client()
        .post(auth + '/invitations/accept')
        .set(headers)
        .send(data);
    const expired = await issueForMember();
    await redeem(expired, root).expect(409);
    await app
      .get(DataSource)
      .query('UPDATE apartment_invitations SET "expiresAt"=now() WHERE id=$1', [
        expired.invitationId,
      ]);
    await redeem(expired).expect(409);
    const revoked = await issueForMember();
    await client()
      .delete(admin + '/roles/' + custom)
      .set(first)
      .expect(409);
    const invitationId = revoked.invitationId;
    await client()
      .delete(admin + '/invitations/' + invitationId)
      .set(first)
      .expect(200);
    await redeem(revoked).expect(409);
    await client()
      .delete(admin + '/roles/' + custom)
      .set(first)
      .expect(200);
    expect((await getTeam(first)).history).toHaveLength(2);
    expect((await getTeam(second)).history).toHaveLength(0);
    await invite(first, custom).expect(400);
    await grant(rootId, 'create', true).expect(200);
    const c = (
      await create({
        ...input,
        requestId: randomUUID(),
        address: '丙路',
      }).expect(201)
    ).body.data.apartmentId;
    await grant(rootId, 'create', false).expect(200);
    const operatorHome = await enter(root, c);
    for (const [headers, code] of [
      [operatorHome, 'operator'],
      [first, 'administrator'],
      [second, 'partner'],
    ] as const) {
      const issued = (
        await invite(headers, await role(headers, code)).expect(201)
      ).body.data;
      const [invitation] = (
        await client()
          .get(auth + '/invitations')
          .set(member)
          .expect(200)
      ).body.data;
      const accept = () =>
        client()
          .post(auth + '/invitations/accept')
          .set(member)
          .send({ invitationId: invitation.id, token: issued.token });
      expect(
        (await Promise.all([accept(), accept()])).map((r) => r.status).sort(),
      ).toEqual([201, 409]);
    }
    const ma = await enter(member, a),
      mb = await enter(member, b);
    await client()
      .get(admin + '/settings')
      .set(ma)
      .expect(200);
    await client()
      .get(admin + '/settings')
      .set(mb)
      .expect(403);
    const id = (await getTeam(first)).members[1].membershipId;
    const partnerId = (await getTeam(second)).members[1].membershipId;
    const otherId = (await getTeam(first)).members[0].membershipId;
    const cards = await client()
      .get(auth + '/apartment-summaries')
      .set(member)
      .query({ membershipIds: [id, partnerId, otherId] })
      .expect(200);
    expect(cards.body.data).toHaveLength(2);
    expect(cards.body.data).toContainEqual({
      membershipId: partnerId,
      apartmentId: b,
      canViewLedger: true,
      unavailable: [],
    });
    expect(cards.body.data).toContainEqual(
      expect.objectContaining({
        membershipId: id,
        rooms: expect.any(Number),
        unavailable: [],
      }),
    );
    expect(
      (
        await client()
          .get('/api/v1/staff/dashboard/summary')
          .set(mb)
          .expect(200)
      ).body.data,
    ).toEqual({});
    await client()
      .get(auth + '/apartment-summaries')
      .set(mb)
      .query({ membershipIds: id })
      .expect(403);
    await client()
      .get('/api/v1/staff/dashboard/summary')
      .set(member)
      .expect(401);
    await addRoom(mb, b).expect(403);
    const cash = await client()
      .get('/api/v1/staff/ledger/cash?period=2026-12')
      .set(mb)
      .expect(200);
    expect(cash.body.data).toEqual({ total: 0, items: [] });
    for (const path of [
      'tenants',
      'payments',
      'imports/migration/export',
      'ledger/cash/export?period=2026-12',
    ]) {
      await client()
        .get('/api/v1/staff/' + path)
        .set(mb)
        .expect(403);
    }
    await client()
      .post('/api/v1/staff/payments/' + randomUUID() + '/refunds')
      .set(mb)
      .send({})
      .expect(403);
    const delegate = (enabled: boolean) =>
      client()
        .put(admin + '/members/' + id + '/delegation')
        .set(first)
        .send({ enabled });
    await delegate(true).expect(200);
    const team = await getTeam(ma);
    expect(
      team.members.every((m: { manageable: boolean }) => !m.manageable),
    ).toBe(true);
    await invite(ma, await role(first, 'administrator')).expect(403);
    const third = 'visitor';
    const issued = (
      await client()
        .post(platform + '/users')
        .set(root)
        .send({ account: third, username: '访客' })
        .expect(201)
    ).body.data;
    await client()
      .post(auth + '/activate')
      .send({ token: issued.token, newPassword: password })
      .expect(201);
    const visitor = await login(third);
    const ordinary = team.roles.find(
      (r: { assignable: boolean }) => r.assignable,
    );
    const pending = (
      await client()
        .post(admin + '/invitations')
        .set(ma)
        .send({ account: third, roleId: ordinary.id })
        .expect(201)
    ).body.data;
    const delegatedInvite = (await getTeam(ma)).invitations[0];
    await delegate(false).expect(200);
    await redeem(
      { invitationId: delegatedInvite.id, token: pending.token },
      visitor,
    ).expect(409);
    await client()
      .post(admin + '/members/' + id + '/ownership')
      .set(first)
      .send({ password: 'IncorrectPass123' })
      .expect(403);
    await client()
      .get(admin + '/team')
      .set(ma)
      .expect(403);
    const transfer = () =>
      client()
        .post(admin + '/members/' + id + '/ownership')
        .set(first)
        .send({ password });
    expect(
      (await Promise.all([transfer(), transfer()])).map((r) => r.status).sort(),
    ).toEqual([201, 403]);
    await client()
      .get(admin + '/team')
      .set(first)
      .expect(403);
    const operatorId = (await getTeam(operatorHome)).members[1].membershipId;
    const ownCards = (
      await client()
        .get(auth + '/apartment-summaries')
        .set(member)
        .query({ membershipIds: [id, partnerId, operatorId] })
        .expect(200)
    ).body.data;
    expect(ownCards).toHaveLength(3);
    expect(ownCards).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          membershipId: id,
          canViewLedger: true,
          rooms: 1,
        }),
        {
          membershipId: partnerId,
          apartmentId: b,
          canViewLedger: true,
          unavailable: [],
        },
        expect.objectContaining({
          membershipId: operatorId,
          canViewLedger: false,
          rooms: 0,
          collectibleCount: 0,
        }),
      ]),
    );
    const mc = await enter(member, c);
    await client().get('/api/v1/staff/dashboard/summary').set(mc).expect(200);
    await client()
      .get('/api/v1/staff/ledger/cash?period=2026-12')
      .set(mc)
      .expect(403);
    await addRoom(mc, c).expect(403);
    const oldOwner = (await getTeam(ma)).members[1].membershipId;
    await client()
      .delete(admin + '/members/' + oldOwner)
      .set(ma)
      .expect(200);
    await client()
      .get(admin + '/settings')
      .set(first)
      .expect(401);
    await client()
      .get(admin + '/settings')
      .set(second)
      .expect(200);
    await client()
      .post(admin + '/roles')
      .set(ma)
      .send({ name: '只读房间', permissions: ['room:view'] })
      .expect(201);
    const viewer = (await getTeam(ma)).roles.find(
      (r: { name: string }) => r.name === '只读房间',
    );
    const rejoin = (
      await client()
        .post(admin + '/invitations')
        .set(ma)
        .send({ account: 'root', roleId: viewer.id })
        .expect(201)
    ).body.data;
    await redeem(
      {
        invitationId: (await getTeam(ma)).invitations[0].id,
        token: rejoin.token,
      },
      root,
    ).expect(201);
    const joined = (await getTeam(ma)).members[1].membershipId;
    expect(joined).not.toBe(oldOwner);
    const readOnly = await enter(root, a);
    await client().get(rooms).set(readOnly).expect(200);
    await addRoom(readOnly, a).expect(403);
    await client()
      .put(admin + '/members/' + joined + '/roles')
      .set(ma)
      .send({ roleId: await role(ma, 'administrator') })
      .expect(200);
    await client()
      .get(admin + '/settings')
      .set(readOnly)
      .expect(200);
    await client().get(rooms).set(first).expect(401);
    const access = (enabled: boolean, expectedVersion: number) =>
      client()
        .patch(platform + '/apartments/' + b + '/access')
        .set(root)
        .send({ enabled, expectedVersion, reason: '测试' });
    // 请求已经通过守卫，在进入领域写事务前停用，锁后校验必须拦截它。
    const roomService = app.get(ApartmentRoomsService);
    const originalCreate = roomService.create.bind(roomService);
    const inFlight = jest
      .spyOn(roomService, 'create')
      .mockImplementationOnce(async (...args) => {
        await access(false, 0).expect(200);
        return originalCreate(...args);
      });
    try {
      await client()
        .post(roomPath(b))
        .set(second)
        .send({ roomNo: '302' })
        .expect(401);
      expect(inFlight).toHaveBeenCalledTimes(1);
    } finally {
      inFlight.mockRestore();
    }
    await client()
      .post(roomPath(b))
      .set(second)
      .send({ roomNo: '302' })
      .expect(401);
    await access(true, 0).expect(409);
    await access(true, 1).expect(200);
    const restored = await enter(root, b);
    expect(
      (await client().get(rooms).set(restored).expect(200)).body.data.total,
    ).toBe(1);
    const resumed = (
      await client()
        .get(platform + '/apartments')
        .set(root)
        .expect(200)
    ).body.data.find((p: { apartmentId: string }) => p.apartmentId === b);
    expect(resumed.breaks).toHaveLength(1);
    expect(resumed.breaks[0].confirmed).toBe(false);
    const recover = () =>
      client()
        .put(platform + '/apartments/' + b + '/breaks/1/confirm')
        .set(root)
        .send({ reason: '核对补跑' });
    await recover().expect(200);
    await recover().expect(409);
    await client()
      .get(admin + '/settings')
      .set(second)
      .expect(401);
    await client()
      .get(admin + '/settings')
      .set(await enter(root, b))
      .expect(200);
    const memberId = (
      await client()
        .get(auth + '/access')
        .set(member)
    ).body.data.id;
    await client()
      .patch(platform + '/users/' + memberId + '/status')
      .set(root)
      .send({ enabled: false, reason: '未交接' })
      .expect(409);
    await client().get('/api/v1/staff/imports/model').set(ma).expect(403);
    await client().get('/api/v1/staff/imports/model').set(member).expect(403);
    await grant(memberId, 'model', true).expect(200);
    await client().get('/api/v1/staff/imports/model').set(member).expect(200);
    await grant(memberId, 'model', false).expect(200);
    await client().get('/api/v1/staff/imports/model').set(member).expect(403);
    const reissue = () =>
      client()
        .post(platform + '/users/' + memberId + '/credentials')
        .set(root)
        .send({ reason: '找回' })
        .expect(201);
    const old = (await reissue()).body.data.token;
    const fresh = (await reissue()).body.data.token;
    await client()
      .post(auth + '/credential-account')
      .send({ token: old })
      .expect(400);
    expect(
      (
        await client()
          .post(auth + '/credential-account')
          .send({ token: fresh })
          .expect(201)
      ).body.data,
    ).toEqual({ account });
    await client()
      .post(auth + '/activate')
      .send({ token: old, newPassword: password })
      .expect(400);
    await client()
      .post(auth + '/activate')
      .send({ token: fresh, newPassword: password })
      .expect(201);
    await client()
      .get(auth + '/profile')
      .set(member)
      .expect(401);
    await client()
      .get(admin + '/settings')
      .set(ma)
      .expect(401);
    const logs = await app
      .get(DataSource)
      .query('SELECT * FROM operation_audits');
    expect(
      logs.filter((l: { action: string }) => l.action === 'room.target-rent'),
    ).toHaveLength(1);
    expect(
      logs.some((l: { membershipId: string }) => l.membershipId === oldOwner),
    ).toBe(true);
    expect(JSON.stringify(logs)).not.toContain(token);
  });
  it('两套存量样例按指定所有者建立独立岗位并修复预置权限', async () => {
    const db = app.get(DataSource);
    const ids = [randomUUID(), randomUUID()];
    const accounts = [randomUUID(), randomUUID()];
    await db.transaction(async (manager) => {
      for (const id of accounts)
        await manager.query(
          `INSERT INTO users(id,account,username,"passwordHash") VALUES ($1,$2,'样例','!')`,
          [id, id.slice(0, 15)],
        );
      for (const id of ids) {
        await bindApartment(manager, id);
        await manager.query(
          "INSERT INTO apartments(id,name,address) VALUES ($1,'存量','样例')",
          [id],
        );
      }
    });
    const sessions = app.get(ApartmentSessionService);
    expect(await sessions.choices(accounts[0])).toEqual([]);
    await db.transaction(async (manager) => {
      for (const [i, id] of ids.entries()) {
        await initializeApartmentAccess(
          manager,
          id,
          accounts[i],
          randomUUID(),
          'sample',
        );
        const [{ id: memberId }] = await manager.query<{ id: string }[]>(
          'INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id',
          [id, accounts[1 - i]],
        );
        await manager.query(
          `INSERT INTO apartment_member_roles SELECT $1,$2,id,true FROM apartment_roles WHERE "apartmentId"=$1 AND code='partner'`,
          [id, memberId],
        );
      }
      await manager.query(
        `UPDATE apartment_roles SET permissions=ARRAY['*'] WHERE "apartmentId"=$1 AND code='partner'`,
        [ids[0]],
      );
      await syncApartmentRoles(manager, ids[0]);
    });
    for (const [i, account] of accounts.entries()) {
      const choices = await sessions.choices(account);
      expect(choices).toHaveLength(2);
      expect(choices).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ apartmentId: ids[i], isOwner: true }),
          expect.objectContaining({
            apartmentId: ids[1 - i],
            isOwner: false,
            role: '合伙人',
          }),
        ]),
      );
    }
    const roles = await db.query<{ id: string; permissions: string[] }[]>(
      `SELECT id,permissions FROM apartment_roles WHERE "apartmentId"=ANY($1) AND code='partner'`,
      [ids],
    );
    expect(roles).toHaveLength(2);
    expect(roles[0].id).not.toBe(roles[1].id);
    expect(roles[0].permissions).toEqual(roles[1].permissions);
  });
});

/** 在同一条池连接上验证事务结束清除上下文。 */
async function verifySettingsScope(db: DataSource, a: string, b: string) {
  const runner = db.createQueryRunner();
  await runner.connect();
  try {
    const [role] = await runner.query(
      'SELECT rolsuper OR rolbypassrls AS elevated FROM pg_roles WHERE rolname=current_user',
    );
    for (const id of [a, b]) {
      await runner.startTransaction();
      expect(role.elevated).toBe(false);
      expect(await runner.query('SELECT id FROM rooms')).toEqual([]);
      const read = () =>
        runner.query('SELECT "apartmentId" FROM apartment_settings');
      expect(await read()).toEqual([]);
      await bindApartment(runner.manager, id);
      expect(await read()).toEqual([{ apartmentId: id }]);
      expect(await runner.query('SELECT "apartmentId" FROM rooms')).toEqual([
        { apartmentId: id },
      ]);
      expect(await runner.query('SELECT id FROM apartment_overview')).toEqual([
        { id },
      ]);
      if (id === a) await runner.commitTransaction();
      else await runner.rollbackTransaction();
    }
    await runner.startTransaction();

    await expect(
      runner.query(
        'INSERT INTO apartment_settings ("apartmentId") VALUES ($1)',
        [a],
      ),
    ).rejects.toMatchObject({ code: '42501' });
  } finally {
    if (runner.isTransactionActive) await runner.rollbackTransaction();
    await runner.release();
  }
}
