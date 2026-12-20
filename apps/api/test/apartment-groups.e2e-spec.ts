import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  createApartment,
  createUser,
  createMember,
} from './helpers';

describe('个人公寓组合', () => {
  let app: INestApplication;
  const path = '/api/v1/staff/auth/apartment-groups';
  const api = () => request(app.getHttpServer());
  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app?.close();
  });

  it('限制账号、名称和公寓范围，删除组合不影响公寓', async () => {
    const { headers } = await createUser(app, 'creator'),
      other = await createUser(app);
    const a = await createApartment(app, headers);
    const create = (name: string, apartmentIds: string[]) =>
      api().post(path).set(headers).send({ name, apartmentIds });
    await api().get(path).set(a.headers).expect(403);
    await create(' 全部公寓 ', []).expect(400);
    await create(' ', []).expect(400);
    await create('重复', [a.id, a.id.toUpperCase()]).expect(400);
    await api()
      .post(path)
      .set(other.headers)
      .send({ name: '越权', apartmentIds: [a.id] })
      .expect(400);
    const group = (await create(' 南湖 ', [a.id]).expect(201)).body.data;
    expect(group).toMatchObject({
      name: '南湖',
      version: 1,
      apartmentCount: 1,
      roomScopeCount: 1,
    });
    await create('南湖', []).expect(409);
    const url = path + '/' + group.id;
    await api().get(url).set(other.headers).expect(404);
    await api()
      .patch(url)
      .set(other.headers)
      .send({ version: 1, name: '其他' })
      .expect(404);
    await api()
      .delete(url + '?version=1')
      .set(other.headers)
      .expect(404);
    expect((await api().get(path).set(other.headers)).body.data).toEqual([]);
    await api()
      .delete(url + '?version=1')
      .set(headers)
      .expect(200);
    await api().get(url).set(headers).expect(404);
    await create('南湖', [a.id]).expect(201);
  });

  it('空组合、多个组合复用、成员顺序、全量排序及并发版本冲突', async () => {
    const { headers } = await createUser(app, 'creator');
    const a = await createApartment(app, headers),
      b = await createApartment(app, headers);
    const create = async (name: string, apartmentIds: string[]) =>
      (
        await api()
          .post(path)
          .set(headers)
          .send({ name, apartmentIds })
          .expect(201)
      ).body.data.id as string;
    const first = await create('自有', []),
      second = await create('重点', [a.id]);
    const url = path + '/' + first;
    const replace = (version: number, apartmentIds: string[]) =>
      api()
        .put(url + '/items')
        .set(headers)
        .send({ version, apartmentIds });
    const result = await replace(1, [b.id, a.id]).expect(200);
    expect(result.body.data.apartments).toMatchObject([
      { apartmentId: b.id },
      { apartmentId: a.id },
    ]);
    const rename = (name: string) =>
      api().patch(url).set(headers).send({ version: 2, name });
    await rename('重点').expect(409);
    const responses = await Promise.all([rename('组合一'), rename('组合二')]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    await replace(2, []).expect(409);
    await api()
      .delete(url + '?version=2')
      .set(headers)
      .expect(409);
    const order = (groups: { id: string; version: number }[]) =>
      api()
        .put(path + '/order')
        .set(headers)
        .send({ groups });
    const last = { id: second, version: 1 };
    await api()
      .put(path + '/order')
      .set(headers)
      .send({ groups: [[]] })
      .expect(400);
    await order([last]).expect(409);
    await order([last, last]).expect(400);
    const sorted = await order([last, { id: first, version: 3 }]).expect(200);
    expect(sorted.body.data).toMatchObject([
      { id: second, version: 2 },
      { id: first, version: 4 },
    ]);
    expect((await replace(4, []).expect(200)).body.data.apartments).toEqual([]);
  });

  it('停用时隐藏，恢复后可见，正式退出后删除组合关联', async () => {
    const owner = await createUser(app, 'creator');
    const a = await createApartment(app, owner.headers);
    const member = await createMember(app, a.headers, ['bill:view']);
    const headers = { Authorization: 'Bearer ' + member.token };
    const group = (
      await api()
        .post(path)
        .set(headers)
        .send({ name: '账务', apartmentIds: [a.id] })
        .expect(201)
    ).body.data;
    expect(group).toMatchObject({ apartmentCount: 1, roomScopeCount: 0 });
    const read = async () =>
      (
        await api()
          .get(path + '/' + group.id)
          .set(headers)
          .expect(200)
      ).body.data;
    const db = app.get(DataSource);
    const pause = (value: boolean) =>
      db.query(
        'UPDATE apartment_access SET suspended=$1 WHERE "apartmentId"=$2',
        [value, a.id],
      );
    await pause(true);
    expect((await read()).apartments).toEqual([]);
    const edit = (apartmentIds: string[]) =>
      api()
        .put(path + '/' + group.id + '/items')
        .set(headers)
        .send({ version: 1, apartmentIds });
    await edit([a.id]).expect(400);
    await edit([]).expect(200);
    await pause(false);
    expect((await read()).apartmentCount).toBe(1);
    await db.query(
      'UPDATE apartment_members SET "endedAt"=now() WHERE "userId"=$1',
      [member.userId],
    );
    expect(await read()).toMatchObject({ version: 3, apartments: [] });
    expect(
      await db.query('SELECT FROM apartment_group_items WHERE "groupId"=$1', [
        group.id,
      ]),
    ).toEqual([]);
  });
});
