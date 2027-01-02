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
import {
  createTestApp,
  createUser,
  createApartment,
  createMember,
} from './helpers';

describe('平台、账号与公寓授权', () => {
  let app: INestApplication;
  const password = 'ApartmentPass123';
  const auth = '/api/v1/staff/auth';
  const platform = '/api/v1/platform';
  const admin = '/api/v1/staff/apartment-admin';
  const client = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: 'Bearer ' + token });
  let root: ReturnType<typeof bearer>;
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
        account: '13900000000',
        username: '平台',
        password,
        confirmPassword: password,
      })
      .expect(201);
    root = await login('13900000000');
  });
  afterAll(async () => {
    await app?.close();
  });

  it('只读经营按栋分项授权，原件不共享，副本可撤回', async () => {
    const owner = await createUser(app, 'creator');
    const { headers, id } = await createApartment(app, owner.headers);
    const other = await createApartment(app, owner.headers, '其他公寓');
    const old = await createMember(app, headers, 'partner');
    const rooms = await createMember(app, headers, 'partner_r');
    const viewer = await createMember(app, headers, 'partner_rec');
    const limited = await createMember(app, headers, 'partner_e');
    const foreign = await createMember(app, other.headers, 'partner_rec');
    const base = '/api/v1/staff/';
    const get = (path: string) => client().get(base + path);
    await get('ledger/operating-rooms').set(old.headers).expect(403);
    await get('ledger/operating-rooms').set(rooms.headers).expect(200);
    await get('ledger/operating-rooms').set(limited.headers).expect(403);
    const input = {
      apartmentId: id,
      expenseCategory: '不可披露',
      amount: 35,
      paid: false,
      occurredDate: '2026-09-01',
    };
    const expense = (
      await client()
        .post(base + 'expenses/manual')
        .set(headers)
        .send(input)
        .expect(201)
    ).body.data.id;
    const path = 'ledger/evidence/expense/' + expense;
    await get(path).set(foreign.headers).expect(404);
    await get(path).set(rooms.headers).expect(403);
    const result = await get(path).set(limited.headers).expect(200);
    expect(result.text).not.toContain('不可披露');
    expect(result.body.data.copyAllowed).toBe(false);
    const item = 'expenses/' + expense;
    await get(item + '/voucher')
      .set(viewer.headers)
      .expect(403);
    const copy = item + '/shared-copy';
    await client()
      .post(base + copy)
      .set(headers)
      .attach(
        'file',
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
          'base64',
        ),
        'copy.png',
      )
      .expect(201);
    await get(copy).set(limited.headers).expect(403);
    await get(copy).set(foreign.headers).expect(404);
    expect(
      (await get(copy).set(viewer.headers).expect(200)).body.data.image,
    ).toMatch(/^data:image/);
    await client()
      .post(base + item + '/revoke-copy')
      .set(viewer.headers)
      .expect(403);
    const journal = 'ledger/journal?period=2026-09';
    const full = await get(journal)
      .set(viewer.headers)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    expect(full.body.data.totals.payable).toBe(35);
    expect(full.body.data.accruals).toEqual([
      expect.objectContaining({
        category: '账期应付',
        amount: 35,
        evidenceId: expense,
      }),
    ]);
    expect(full.text).not.toContain(input.expenseCategory);
    // 同一账号在另一栋管理，切换范围不应获得本栋原件或共享图片。
    await app.get(DataSource).query(
      `
      WITH m AS (INSERT INTO apartment_members ("apartmentId","userId") VALUES ($1,$2) RETURNING id)
      INSERT INTO apartment_member_roles SELECT $1,m.id,r.id,true FROM m,apartment_roles r
      WHERE r."apartmentId"=$1 AND r.code='administrator'`,
      [other.id, viewer.userId],
    );
    const account = bearer(viewer.token);
    const managed = await enter(account, other.id);
    await get(copy).set(managed).expect(404);
    await get(path).set(managed).expect(404);
    const currentRole = await role(headers, 'partner_rec');
    const member = (await getTeam(headers)).members.find(
      (m: { roleId: string }) => m.roleId === currentRole,
    );
    const replaceRole = (roleId: string) =>
      client()
        .put(admin + '/members/' + member.membershipId + '/roles')
        .set(headers)
        .send({ roleId })
        .expect(200);
    await replaceRole(await role(headers, 'partner'));
    const restricted = await enter(account, id);
    for (const target of [path, copy, 'ledger/operating-rooms']) {
      const denied = await get(target).set(viewer.headers);
      expect([401, 403]).toContain(denied.status);
      await get(target).set(restricted).expect(403);
    }
    const redacted = await get(journal).set(restricted).expect(200);
    expect(redacted.body.data.totals).toEqual(full.body.data.totals);
    expect(redacted.body.data.accruals).toBeUndefined();
    expect(redacted.text).not.toContain(expense);
    await client()
      .post(base + 'expenses/manual')
      .set(managed)
      .send({ ...input, apartmentId: other.id, amount: 72 })
      .expect(201);
    expect(
      (await get(journal).set(managed).expect(200)).body.data.totals.payable,
    ).toBe(72);
    await replaceRole(currentRole);
    const restored = await enter(account, id);
    await get(copy)
      .set(restored)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    await client()
      .post(base + item + '/revoke-copy')
      .set(headers)
      .expect(201);
    expect((await get(copy).set(restored).expect(200)).body.data.shared).toBe(
      false,
    );
  });
  it('邀请预览与实际权限一致，降为基础合伙人后旧令牌不再可查房间', async () => {
    const owner = await createUser(app, 'creator');
    const { headers, id } = await createApartment(app, owner.headers);
    const guest = await createUser(app);
    await app
      .get(DataSource)
      .query(
        'UPDATE users SET account=phone,"smsRegistered"=true WHERE id=$1',
        [guest.userId],
      );
    const roleId = await role(headers, 'partner_rec');
    await client()
      .post(admin + '/invitations')
      .set(headers)
      .send({
        phone: guest.phone,
        roleId,
        additionalRoleIds: [await role(headers, 'operator')],
      })
      .expect(400);
    const issued = (await inviteTo(guest.phone)(headers, roleId).expect(201))
      .body.data;
    const [invitation] = (
      await client()
        .get(auth + '/invitations')
        .set(guest.headers)
        .expect(200)
    ).body.data;
    expect(invitation.permissions).toEqual([
      'ledger:copy',
      'ledger:evidence',
      'ledger:rooms',
      'ledger:view',
    ]);
    await redeem(
      { token: issued.token, invitationId: invitation.id },
      guest.headers,
    ).expect(201);
    const session = await enter(guest.headers, id);
    const route = '/api/v1/staff/ledger/operating-rooms';
    await client().get(route).set(session).expect(200);
    const membership = (await getTeam(headers)).members.find(
      (m: { roleId: string }) => m.roleId === roleId,
    );
    await client()
      .put(admin + '/members/' + membership.membershipId + '/roles')
      .set(headers)
      .send({ roleId: await role(headers, 'partner') })
      .expect(200);
    const stale = await client().get(route).set(session);
    expect([401, 403]).toContain(stale.status);
    await client()
      .get(route)
      .set(await enter(guest.headers, id))
      .expect(403);
  });
  it('固定公寓仅限本人账号和有效成员关系，重复设置保持同一结果', async () => {
    const owner = await createUser(app, 'creator');
    const other = await createUser(app);
    const { headers } = await createApartment(app, owner.headers);
    const choices = async () =>
      (
        await client()
          .get(auth + '/apartments')
          .set(owner.headers)
          .expect(200)
      ).body.data;
    const [choice] = await choices();
    expect(choice.pinned).toBe(false);
    const pin = (actor: typeof headers, pinned: boolean) =>
      client()
        .put(auth + '/apartments/' + choice.membershipId + '/pin')
        .set(actor)
        .send({ pinned });
    await pin(other.headers, true).expect(404);
    await pin(headers, true).expect(403);
    expect((await choices())[0].pinned).toBe(false);
    await pin(owner.headers, true).expect(200);
    await pin(owner.headers, true).expect(200);
    expect((await choices())[0].pinned).toBe(true);
    await pin(owner.headers, false).expect(200);
    expect((await choices())[0].pinned).toBe(false);
    await app
      .get(DataSource)
      .query(
        'UPDATE apartment_access SET suspended=true WHERE "apartmentId"=$1',
        [choice.apartmentId],
      );
    await pin(owner.headers, true).expect(404);
    expect(await choices()).toEqual([]);
  });

  it('同一账号并发重试建寓只消耗一个名额', async () => {
    const input = { name: '并发公寓', address: '重试路' };
    const create = (data: typeof input & { requestId: string }) =>
      client()
        .post(auth + '/apartments')
        .set(root)
        .send(data);
    const race = { ...input, requestId: randomUUID() };
    const [one, two] = await Promise.all([
      create(race).expect(201),
      create(race).expect(201),
    ]);
    expect(one.body.data).toEqual(two.body.data);

    expect(
      await app
        .get(DataSource)
        .query('SELECT id FROM apartment_directory WHERE address=$1', [
          '重试路',
        ]),
    ).toEqual([{ id: one.body.data.apartmentId }]);
  });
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
  const inviteTo =
    (account: string) => (headers: ReturnType<typeof bearer>, roleId: string) =>
      client()
        .post(admin + '/invitations')
        .set(headers)
        .send({ phone: account, roleId });
  const redeem = (
    data: { token: string; invitationId: string },
    headers: ReturnType<typeof bearer>,
  ) =>
    client()
      .post(auth + '/invitations/accept')
      .set(headers)
      .send(data);

  it('跨寓岗位、失效邀请与已撤销邀请均不能授权，历史只在原寓可见', async () => {
    const owner = await createUser(app, 'creator');
    const root = owner.headers;
    const { headers: first } = await createApartment(app, root);
    const { headers: second } = await createApartment(app, root);
    const recipient = await createUser(app);
    await app
      .get(DataSource)
      .query(
        'UPDATE users SET account=phone,"smsRegistered"=true WHERE id=$1',
        [recipient.userId],
      );
    const member = recipient.headers;
    const invite = inviteTo(recipient.phone);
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
    const expired = await issueForMember();
    const inbox = await client()
      .get(auth + '/invitations')
      .set(member)
      .expect(200);
    expect(inbox.body.data).toContainEqual(
      expect.objectContaining({
        id: expired.invitationId,
        permissions: ['room:view'],
      }),
    );
    const unrelated = await client()
      .get(auth + '/invitations')
      .set(root)
      .expect(200);
    expect(unrelated.body.data).not.toContainEqual(
      expect.objectContaining({ id: expired.invitationId }),
    );
    await redeem(expired, root).expect(409);
    await app
      .get(DataSource)
      .query('UPDATE apartment_invitations SET "expiresAt"=now() WHERE id=$1', [
        expired.invitationId,
      ]);
    await redeem(expired, member).expect(409);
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
    await redeem(revoked, member).expect(409);
    await client()
      .delete(admin + '/roles/' + custom)
      .set(first)
      .expect(200);
    expect((await getTeam(first)).history).toHaveLength(2);
    expect((await getTeam(second)).history).toHaveLength(0);
    await invite(first, custom).expect(400);
  });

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
  const rooms = admin + '/rooms';
  const roomPath = (id: string) => '/api/v1/staff/apartments/' + id + '/rooms';
  const addRoom = (headers: ReturnType<typeof bearer>, id: string) =>
    client().post(roomPath(id)).set(headers).send({ roomNo: '301' });

  it('受委派管理员不可管理自己或所有者，撤权后邀请失效', async () => {
    const owner = await createUser(app, 'owner');
    const first = owner.headers;
    const member = await createMember(app, first, 'administrator');
    const ma = member.headers;
    const members = (await getTeam(first)).members;
    const ownerId = members.find(
      (m: { isOwner: boolean }) => m.isOwner,
    ).membershipId;
    const id = members.find(
      (m: { isOwner: boolean }) => !m.isOwner,
    ).membershipId;
    const delegate = (enabled: boolean) =>
      client()
        .put(admin + '/members/' + id + '/delegation')
        .set(first)
        .send({ enabled });
    await delegate(true).expect(200);
    const team = await getTeam(ma);
    expect(
      team.members.map((m: { membershipId: string }) => m.membershipId).sort(),
    ).toEqual([ownerId, id].sort());
    expect(
      team.members.every((m: { manageable: boolean }) => !m.manageable),
    ).toBe(true);
    const guest = await createUser(app);
    const visitor = bearer(guest.token);
    const third = guest.phone;
    await app
      .get(DataSource)
      .query('UPDATE users SET "smsRegistered"=true WHERE id=$1', [
        guest.userId,
      ]);
    const invite = inviteTo(third);
    await invite(ma, await role(first, 'administrator')).expect(403);
    await invite(ma, await role(first, 'partner_rec')).expect(403);
    expect(
      team.roles.find((r: { code: string }) => r.code === 'partner_re')
        .assignable,
    ).toBe(true);
    expect((await getTeam(ma)).invitations).toHaveLength(0);
    const ordinary = team.roles.find(
      (r: { assignable: boolean }) => r.assignable,
    );
    const pending = (await invite(ma, ordinary.id).expect(201)).body.data;
    const delegatedInvite = (await getTeam(ma)).invitations[0];
    await delegate(false).expect(200);
    await redeem(
      { invitationId: delegatedInvite.id, token: pending.token },
      visitor,
    ).expect(409);
    await client()
      .get(admin + '/team')
      .set(ma)
      .expect(403);
  });

  it('事务前停用拒绝在途写入，重新开放后仅新会话可访问并确认补跑', async () => {
    const { id: b, headers: second } = await createApartment(app, root);
    await addRoom(second, b).expect(201);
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
  });

  it('同名公寓设置、房间、批量定价与操作审计各自独立', async () => {
    const { id: a, headers: first } = await createApartment(
      app,
      root,
      '同名',
      '甲路',
    );
    const { id: b, headers: second } = await createApartment(
      app,
      root,
      '同名',
      '乙路',
    );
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
    const logs = await app
      .get(DataSource)
      .query('SELECT * FROM operation_audits');
    expect(
      logs.filter((l: { action: string }) => l.action === 'room.target-rent'),
    ).toHaveLength(1);
  });

  it('平台与经营权限分离，跨寓岗位在所有权交接、撤权和重入后按最新身份生效', async () => {
    const rootId = (
      await client()
        .get(auth + '/access')
        .set(root)
        .expect(200)
    ).body.data.id;
    const db = app.get(DataSource);
    const [tech] = await db.query<{ id: string }[]>(
      "SELECT id FROM platform_roles WHERE name='技术管理员'",
    );
    const assign = (id: string, roleIds: string[]) =>
      client()
        .put(platform + '/users/' + id + '/roles')
        .set(root)
        .send({ roleIds, reason: '验证角色' });
    await assign(rootId, []).expect(403);
    await client()
      .patch(platform + '/users/' + rootId + '/status')
      .set(root)
      .send({ enabled: false, reason: '保护身份' })
      .expect(403);
    await client().get('/api/v1/staff/users').set(root).expect(404);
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
    const first = await enter(root, a),
      second = await enter(root, b);
    await addRoom(first, a).expect(201);
    const account = '13900000001';
    await db.query(
      'UPDATE users SET account=$1,phone=$1,"smsRegistered"=true WHERE id=$2',
      ['13900000000', rootId],
    );
    const addUser = async (phone: string) => {
      await db.query(
        'INSERT INTO users(account,phone,username,"passwordHash","smsRegistered") SELECT $1,$1,$1,"passwordHash",true FROM users WHERE id=$2',
        [phone, rootId],
      );
    };
    await addUser(account);
    const [receiver] = await db.query<{ id: string }[]>(
      'SELECT id FROM users WHERE account=$1',
      [account],
    );
    await client()
      .put(platform + '/quotas')
      .set(root)
      .send({
        scope: 'user',
        id: receiver.id,
        apartments: 2,
        members: 5,
        rooms: 50,
        reason: '接收公寓',
      })
      .expect(200);
    const member = await login(account);
    await client()
      .get(platform + '/users')
      .set(member)
      .expect(403);
    const invite = inviteTo(account);
    const c = (
      await create({
        ...input,
        requestId: randomUUID(),
        address: '丙路',
      }).expect(201)
    ).body.data.apartmentId;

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
    await client()
      .post(admin + '/members/' + id + '/ownership')
      .set(first)
      .send({ password: 'IncorrectPass123' })
      .expect(403);
    await client()
      .get(admin + '/team')
      .set(ma)
      .expect(403);
    const authorization = async (headers: ReturnType<typeof bearer>) =>
      (
        await client()
          .get(admin + '/authorization')
          .set(headers)
          .expect(200)
      ).body.data;
    await client()
      .get(admin + '/authorization')
      .set(root)
      .expect(401);
    expect(await authorization(first)).toMatchObject({
      isOwner: true,
      permissions: ['*'],
    });
    const transfer = () =>
      client()
        .post(admin + '/members/' + id + '/ownership')
        .set(first)
        .send({ password });
    const setReceiverLimit = (rooms: number) =>
      client()
        .put(platform + '/quotas')
        .set(root)
        .send({
          scope: 'user',
          id: receiver.id,
          apartments: 2,
          members: 5,
          rooms,
          reason: '测试接收方总额度',
        })
        .expect(200);
    await setReceiverLimit(0);
    await transfer().expect(409);
    expect(await authorization(first)).toMatchObject({ isOwner: true });
    await setReceiverLimit(50);
    expect(
      (await Promise.all([transfer(), transfer()])).map((r) => r.status).sort(),
    ).toEqual([201, 403]);
    await client()
      .get(admin + '/team')
      .set(first)
      .expect(403);
    for (const [actor, isCreator] of [
      [root, true],
      [member, false],
    ] as const) {
      const choices = await client()
        .get(auth + '/apartments')
        .set(actor)
        .expect(200);
      expect(choices.body.data).toContainEqual(
        expect.objectContaining({
          apartmentId: a,
          isCreator,
          isOwner: !isCreator,
        }),
      );
    }
    expect(await authorization(first)).toMatchObject({ isOwner: false });
    expect((await authorization(first)).permissions).not.toContain('*');
    expect(await authorization(ma)).toMatchObject({
      isOwner: true,
      permissions: ['*'],
    });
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
    const secondMembership = (await getTeam(second)).members[0].membershipId;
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
    const refreshed = await client()
      .get(auth + '/apartment-summaries')
      .set(root)
      .query({ membershipIds: [oldOwner, secondMembership] })
      .expect(200);
    expect(refreshed.body.data).toMatchObject([
      { apartmentId: b, membershipId: secondMembership },
    ]);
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
        .send({ phone: '13900000000', roleId: viewer.id })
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
    const editViewer = (permission: string) =>
      client()
        .put(admin + '/roles/' + viewer.id)
        .set(ma)
        .send({ name: '只读房间', permissions: [permission] })
        .expect(200);
    await editViewer('ledger:view');
    expect(await authorization(readOnly)).toMatchObject({
      membershipId: joined,
      permissions: ['ledger:view'],
    });
    await client().get(rooms).set(readOnly).expect(403);
    await editViewer('room:view');
    await client().get(rooms).set(readOnly).expect(200);
    await client()
      .put(admin + '/members/' + joined + '/roles')
      .set(ma)
      .send({ roleId: await role(ma, 'administrator') })
      .expect(200);
    await client()
      .get(admin + '/settings')
      .set(readOnly)
      .expect(200);
    await client()
      .put(admin + '/members/' + joined + '/roles')
      .set(ma)
      .send({ roleId: viewer.id })
      .expect(200);
    await client()
      .get(admin + '/settings')
      .set(readOnly)
      .expect(403);
    expect(await authorization(readOnly)).toMatchObject({
      roleId: viewer.id,
      permissions: ['room:view'],
    });
    await client()
      .get(admin + '/authorization')
      .set(first)
      .expect(401);
    await client().get(rooms).set(first).expect(401);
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
    const setTechEnabled = async (enabled: boolean) => {
      const current = (
        await client()
          .get(platform + '/roles')
          .set(root)
          .expect(200)
      ).body.data.roles.find((row: { id: string }) => row.id === tech.id);
      return client()
        .put(platform + '/roles')
        .set(root)
        .send({
          id: tech.id,
          name: current.name,
          description: current.description,
          permissions: current.permissions,
          reason: '核对停用状态',
          enabled,
        });
    };
    expect((await setTechEnabled(false)).status).toBe(200);
    await assign(memberId, [tech.id]).expect(409);
    expect((await setTechEnabled(true)).status).toBe(200);
    await assign(memberId, [tech.id]).expect(200);
    expect((await setTechEnabled(false)).status).toBe(409);
    await client().get('/api/v1/staff/imports/model').set(member).expect(200);
    await assign(memberId, []).expect(200);
    await client().get('/api/v1/staff/imports/model').set(member).expect(403);
    await client()
      .post(platform + '/users/' + memberId + '/credentials')
      .set(root)
      .expect(404);
    const logs = await app
      .get(DataSource)
      .query('SELECT * FROM operation_audits');
    expect(
      logs.some((l: { membershipId: string }) => l.membershipId === oldOwner),
    ).toBe(true);
    expect(JSON.stringify(logs)).not.toContain(rejoin.token);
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
