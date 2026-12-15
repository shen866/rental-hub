import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { DataSource } from 'typeorm';
import {
  convertSnapshot,
  quarantineInventory,
} from '../src/database/snapshot-scope';
import { databaseName } from './env.setup';
import { createTestApp, createUser } from './helpers';
import { useApartmentRuntime } from './postgres.setup';
import { createPaidLease } from './paid-lease.fixture';

it('隔离快照拆分共用档案、重复转换不重记、原全局角色失效', async () => {
  const legacy = await createTestApp();
  const owner = await createUser(legacy, 'owner');
  const employee = await createUser(legacy, 'administrator');
  const a = await createPaidLease(legacy, owner.headers);
  const b = await createPaidLease(legacy, owner.headers);
  const db = legacy.get(DataSource);
  await db.query(
    'UPDATE master_leases SET "landlordId"=(SELECT "landlordId" FROM master_leases LIMIT 1)',
  );
  await db.query(
    'UPDATE leases SET "tenantId"=(SELECT "tenantId" FROM leases LIMIT 1)',
  );
  const [batch] = await db.query(
    `INSERT INTO import_batches ("fileName",status,"sourceFile") VALUES ('共用原件.xlsx','COMPLETED','secret') RETURNING id`,
  );
  await db.query(
    `SELECT save_lease_import_handover(id,jsonb_build_object('leaseRef',ref,'batchId',$1::uuid,'sourceName','共用原件.xlsx','cutoffDate','2026-01-01')) FROM leases`,
    [batch.id],
  );
  await db.query(
    `INSERT INTO operation_audits(action,"targetType","targetId") VALUES ('history.lease','Leases',$1),('history.unknown','legacy',NULL)`,
    [a.id],
  );
  await legacy.close();
  const plan = {
    database: databaseName,
    adminId: owner.userId,
    apartments: [
      {
        apartmentId: a.apartmentId,
        ownerId: owner.userId,
        members: [{ userId: employee.userId, roles: ['partner'] }],
      },
      { apartmentId: b.apartmentId, ownerId: owner.userId },
    ],
  };
  await useApartmentRuntime(async (manager, role) => {
    await expect(
      convertSnapshot(
        manager,
        { ...plan, apartments: plan.apartments.slice(1) },
        role,
      ),
    ).rejects.toThrow('逐套');
    const report = await convertSnapshot(manager, plan, role);
    expect(
      await manager.query(
        'SELECT DISTINCT "batchId" FROM lease_import_handovers',
      ),
    ).toHaveLength(2);
    expect(
      await manager.query(
        'SELECT 1 FROM import_batches WHERE "sourceFile" IS NOT NULL',
      ),
    ).toHaveLength(0);
    expect(
      await manager.query('SELECT id FROM quarantine_import_batches'),
    ).toEqual([{ id: batch.id }]);
    expect(
      await manager.query(
        `SELECT scope,"apartmentId","membershipId" FROM operation_audits WHERE action='history.lease'`,
      ),
    ).toEqual([
      { scope: 'historical', apartmentId: a.apartmentId, membershipId: null },
    ]);
    expect(
      await manager.query(
        `SELECT 1 FROM quarantine_operation_audits WHERE action='history.unknown'`,
      ),
    ).toHaveLength(1);
    const quarantine = await quarantineInventory(manager);
    expect(quarantine).toContainEqual({
      source: 'quarantine_import_batches',
      records: '1',
    });
    expect(quarantine).toContainEqual(
      expect.objectContaining({ source: 'quarantine_operation_audits' }),
    );
    expect(report.filter((r) => r.source === 'payments')).toHaveLength(2);
    const sql = readFileSync(
      resolve(__dirname, '../../../deploy/restore-balances.sql'),
      'utf8',
    );
    const balances = await manager.query(sql);
    expect(balances).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: 'payments',
          apartment: a.apartmentId,
        }),
        expect.objectContaining({
          source: 'payments',
          apartment: b.apartmentId,
        }),
      ]),
    );
    expect(await convertSnapshot(manager, plan, role)).toEqual(report);
    expect(await manager.query(sql)).toEqual(balances);
    expect(await quarantineInventory(manager)).toEqual(quarantine);
    expect(
      await manager.query('SELECT DISTINCT "tenantId" FROM leases'),
    ).toHaveLength(2);
    expect(
      await manager.query('SELECT DISTINCT "landlordId" FROM master_leases'),
    ).toHaveLength(2);
  });
  const scoped = await createTestApp();
  try {
    const req = request(scoped.getHttpServer());
    const auth = '/api/v1/staff/auth/';
    await req
      .get(auth + 'profile')
      .set(owner.headers)
      .expect(401);
    const token = (
      await req
        .post(auth + 'login')
        .send({ account: employee.account, password: 'e2e-pass-123456' })
        .expect(201)
    ).body.data.accessToken;
    expect(
      (
        await req
          .get(auth + 'apartments')
          .auth(token, { type: 'bearer' })
          .expect(200)
      ).body.data,
    ).toMatchObject([{ apartmentId: a.apartmentId, role: '合伙人' }]);
  } finally {
    await scoped.close();
    delete process.env.APARTMENT_MODE;
  }
});
