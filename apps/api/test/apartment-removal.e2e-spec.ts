import { AuditService } from '../src/modules/audit';
import { ConflictException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  createTestApp,
  createUser,
  createMember,
  enterFixture,
  createApartment,
} from './helpers';
import { createPaidLease } from './paid-lease.fixture';
import { databaseName } from './env.setup';
import { migrationDatabase } from './postgres.setup';
import { businessTables } from '../src/database/business-scope';

it('误录删除只清理隔离库内目标公寓，保留人员、审计及同名公寓', async () => {
  const app = await createTestApp();
  try {
    const db = app.get(DataSource);
    const admin = await migrationDatabase();
    for (const connection of [db, admin]) {
      const [row] = await connection.query<{ name: string }[]>(
        'SELECT current_database() AS name',
      );
      expect(row.name).toEqual(databaseName);
      expect(row.name).toMatch(/_[0-9a-f]{32}$/);
    }
    const { headers, token: accountToken } = await createUser(app, 'owner');
    enterFixture(app, headers);
    const { req, apartmentId } = await createPaidLease(app, headers, {
      landlordDeposit: 500,
    });
    await req
      .post('/api/v1/staff/auth/visits')
      .set({ Authorization: 'Bearer ' + accountToken })
      .send({
        contactName: '意向',
        phone: '13800000001',
        startsAt: new Date(
          Math.ceil(Date.now() / 60000) * 60000 + 86400000,
        ).toISOString(),
        note: '',
      })
      .expect(201);
    const viewer = await createMember(app, headers, ['apartment:view']);
    const path = '/api/v1/staff/apartments/' + apartmentId;
    const load = () =>
      req
        .get(path + '/removal')
        .set(headers)
        .expect(200);
    const preview = (await load()).body.data;
    expect(preview).toMatchObject({
      rooms: 2,
      contracts: 1,
      occupied: 1,
      leases: 1,
    });
    const other = await createApartment(app, headers, preview.name);
    await other.run(() =>
      createPaidLease(app, other.headers, { currentApartment: true }),
    );
    const input = {
      name: preview.name,
      acknowledged: true,
      token: preview.token,
    };
    const remove = (body: object, auth = headers) =>
      req
        .post(path + '/remove-mistake')
        .set(auth)
        .send(body);
    await req
      .get(path + '/removal')
      .set(viewer.headers)
      .expect(403);
    await remove(input, viewer.headers).expect(403);
    for (const role of [
      'administrator',
      ['apartment:view', 'apartment:manage'],
    ] as const) {
      const manager = await createMember(
        app,
        headers,
        typeof role === 'string' ? role : [...role],
      );
      await req.get(path).set(manager.headers).expect(200);
      await req
        .get(path + '/removal')
        .set(manager.headers)
        .expect(403);
      await remove(input, manager.headers).expect(403);
    }
    await remove(input, other.headers).expect(404);
    await remove({ ...input, name: '不匹配' }).expect(400);
    await remove({ ...input, acknowledged: false }).expect(400);
    expect((await load()).body.data).toEqual(preview);
    expect(preview).not.toHaveProperty('versions');
    await admin.query(
      `UPDATE rooms SET "roomNo"='222' WHERE "scopeId"=$1 AND "roomNo"='102'`,
      [apartmentId],
    );
    await remove(input).expect(409);
    const changed = (await load()).body.data;
    expect(changed.token).not.toBe(preview.token);
    expect({ ...changed, token: preview.token }).toEqual(preview);
    input.token = changed.token;
    await req
      .post(path + '/rooms/batch')
      .set(headers)
      .send({ rooms: [{ roomNo: '333' }] })
      .expect(201);
    await remove(input).expect(409);
    const snapshot = (await load()).body.data;
    const { token } = snapshot;
    // 在最后一步审计制造失败，核对授权、人员及整套账务随删除事务一同回滚。
    const failure = jest
      .spyOn(app.get(AuditService), 'record')
      .mockRejectedValueOnce(new ConflictException('模拟审计未提交'));
    try {
      await remove({ ...input, token }).expect(409);
    } finally {
      failure.mockRestore();
    }
    expect((await load()).body.data).toEqual(snapshot);
    await remove({ ...input, token }).expect(201);
    expect(
      (
        await req
          .get('/api/v1/staff/auth/visits')
          .set({ Authorization: 'Bearer ' + accountToken })
          .expect(200)
      ).body.data.total,
    ).toBe(1);
    expect([401, 403]).toContain((await req.get(path).set(headers)).status);
    for (const table of [
      ...businessTables,
      'leasing_visits',
      'lease_move_ins',
      'apartment_request_records',
      'ledger_expense_months',
      'ledger_expense_exclusions',
    ]) {
      const [row] = await admin.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM ${table} WHERE "scopeId"=$1`,
        [apartmentId],
      );
      expect([table, row.count]).toEqual([
        table,
        ['tenants', 'landlords', 'apartments'].includes(table) ? 1 : 0,
      ]);
    }
    expect(
      await admin.query(
        'SELECT name,address,code FROM apartments WHERE id=$1 AND "deletedAt" IS NOT NULL',
        [apartmentId],
      ),
    ).toEqual([{ name: '已删除', address: '已删除', code: null }]);
    expect(
      await admin.query(
        'SELECT id FROM operation_audits WHERE action=\'apartment.delete\' AND "apartmentId"=$1',
        [apartmentId],
      ),
    ).toHaveLength(1);
    const [audit] = await admin.query(
      `SELECT details FROM operation_audits WHERE action='apartment.delete' AND "apartmentId"=$1`,
      [apartmentId],
    );
    expect(audit.details).toMatchObject({ rooms: 3, payments: 1, leases: 1 });
    expect(audit.details).not.toHaveProperty('name');
    expect(audit.details).not.toHaveProperty('token');
    const remaining = await req
      .get('/api/v1/staff/apartments/' + other.id + '/removal')
      .set(other.headers)
      .expect(200);
    expect(remaining.body.data).toMatchObject({
      name: preview.name,
      occupied: 1,
      leases: 1,
      payments: 1,
    });
  } finally {
    await app.close();
  }
});
