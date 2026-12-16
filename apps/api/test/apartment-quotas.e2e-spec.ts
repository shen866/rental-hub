import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createApartment, createTestApp, createUser } from './helpers';

describe('公寓最后一个名额的并发竞争', () => {
  let app: INestApplication, db: DataSource;
  const client = () => request(app.getHttpServer());
  const auth = '/api/v1/staff/auth';
  const admin = '/api/v1/staff/apartment-admin';
  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
  });
  afterAll(() => app.close());

  it('两个不同建寓请求只能成功一个，失败请求不产生所有权', async () => {
    const user = await createUser(app, 'creator');
    await db.query('UPDATE user_quotas SET apartments=1 WHERE "userId"=$1', [
      user.userId,
    ]);
    const results = await Promise.all(
      ['甲', '乙'].map((address) =>
        client()
          .post(auth + '/apartments')
          .set(user.headers)
          .send({ name: '同名', address, requestId: randomUUID() }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(
      await db.query(
        'SELECT "apartmentId" FROM owned_apartments WHERE "userId"=$1',
        [user.userId],
      ),
    ).toEqual([
      {
        apartmentId: results.find((r) => r.status === 201)!.body.data
          .apartmentId,
      },
    ]);
  });

  it('两个不同房号竞争一个名额，另一套公寓仍能新增同号房', async () => {
    const user = await createUser(app, 'creator');
    await db.query('UPDATE user_quotas SET rooms=1 WHERE "userId"=$1', [
      user.userId,
    ]);
    const a = await createApartment(app, user.headers),
      b = await createApartment(app, user.headers);
    const add = (apt: typeof a, roomNo: string) =>
      client()
        .post('/api/v1/staff/apartments/' + apt.id + '/rooms')
        .set(apt.headers)
        .send({ roomNo });
    const results = await Promise.all([add(a, '101'), add(a, '102')]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const roomNo = results.find((r) => r.status === 201)!.body.data.roomNo;
    await add(b, roomNo).expect(201);
    for (const apt of [a, b])
      expect(
        await apt.run(() => db.query('SELECT "roomNo" FROM rooms')),
      ).toEqual([{ roomNo }]);
  });

  it('发出邀请不占用名额，两名受邀人同时加入仅一人获权', async () => {
    const user = await createUser(app, 'creator');
    await db.query('UPDATE user_quotas SET members=2 WHERE "userId"=$1', [
      user.userId,
    ]);
    const a = await createApartment(app, user.headers);
    const team = (
      await client()
        .get(admin + '/team')
        .set(a.headers)
        .expect(200)
    ).body.data;
    const roleId = team.roles.find(
      (role: { code: string }) => role.code === 'operator',
    ).id;
    const invite = async () => {
      const member = await createUser(app);
      await db.query(
        'UPDATE users SET account=phone,"smsRegistered"=true WHERE id=$1',
        [member.userId],
      );
      const { body } = await client()
        .post(admin + '/invitations')
        .set(a.headers)
        .send({ phone: member.phone, roleId })
        .expect(201);
      const [invitation] = (
        await client()
          .get(auth + '/invitations')
          .set(member.headers)
          .expect(200)
      ).body.data;
      return {
        member,
        accept: () =>
          client()
            .post(auth + '/invitations/accept')
            .set(member.headers)
            .send({ token: body.data.token, invitationId: invitation.id }),
      };
    };
    const invites = [await invite(), await invite()];
    const results = await Promise.all(invites.map((i) => i.accept()));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = invites[results.findIndex((r) => r.status === 201)].member;
    expect(
      await db.query(
        'SELECT "userId" FROM apartment_members WHERE "apartmentId"=$1 AND "userId"<>$2',
        [a.id, user.userId],
      ),
    ).toEqual([{ userId: winner.userId }]);
  });
});
