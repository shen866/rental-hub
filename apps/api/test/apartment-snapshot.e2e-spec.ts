import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import {
  convertSnapshot,
  quarantineInventory,
} from '../src/database/snapshot-scope';
import { databaseName } from './env.setup';
import { createTestApp } from './helpers';
import { hash } from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { migrationDatabase, useApartmentRuntime } from './postgres.setup';

it('隔离快照拆分共用档案、重复转换不重记、原全局角色失效', async () => {
  // 离线构造尚未分配归属的快照，不启动旧模式应用。
  const db = await migrationDatabase();
  const [owner, employee] = await db.query<
    { userId: string; account: string }[]
  >(
    `INSERT INTO users(account,username,"passwordHash") VALUES ('owner','所有者',$1),('staff','员工',$1) RETURNING id AS "userId",account`,
    [await hash('e2e-pass-123456', 4)],
  );
  await db.query(`UPDATE system_state SET initialized=true;
    INSERT INTO apartments(name,address) VALUES ('甲','测试'),('乙','测试');
    INSERT INTO landlords(name) VALUES ('共用房东');
    INSERT INTO tenants(name,phone,"profileStatus") VALUES ('共用租客','13900000000','COMPLETE');
    INSERT INTO master_leases("apartmentId","landlordId","startDate","endDate","rentAmount") SELECT a.id,l.id,'2025-01-01','2030-01-01',3000 FROM apartments a CROSS JOIN landlords l;
    INSERT INTO rooms("apartmentId","roomNo") SELECT id,'101' FROM apartments;
    INSERT INTO leases(ref,"roomId","tenantId","masterLeaseId","startDate","endDate","rentAmount","waterUnitPrice","powerUnitPrice","depositAmount",status)
      SELECT row_number() over()::text,r.id,t.id,m.id,'2025-01-01','2026-12-31',1000,4,1,1000,'ACTIVE' FROM rooms r JOIN master_leases m USING("apartmentId") CROSS JOIN tenants t;
    INSERT INTO payments("leaseId","recordedById",amount,method,"paidAt") SELECT id,(SELECT id FROM users WHERE account='owner'),1000,'CASH',now() FROM leases;`);
  const [a, b] = await db.query<{ id: string; apartmentId: string }[]>(
    'SELECT l.id,r."apartmentId" FROM leases l JOIN rooms r ON r.id=l."roomId"',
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
  await db.destroy();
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
      .auth(
        scoped.get(JwtService).sign({ sub: owner.userId, sessionVersion: 0 }),
        { type: 'bearer' },
      )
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
  }
});
