import { ApartmentAddress1797638400035 } from '../src/database/migrations/1797638400035-ApartmentAddress';
import { VisitIntent1797638400033 } from '../src/database/migrations/1797638400033-VisitIntent';
import { CurrentLogin1797638400032 } from '../src/database/migrations/1797638400032-CurrentLogin';
import { BookingSourceVisit1797638400029 } from '../src/database/migrations/1797638400029-BookingSourceVisit';
import { LedgerReadPaths1797638400027 } from '../src/database/migrations/1797638400027-LedgerReadPaths';
import { AllocationOrder1797638400026 } from '../src/database/migrations/1797638400026-AllocationOrder';
import { ApartmentGroups1797638400017 } from '../src/database/migrations/1797638400017-ApartmentGroups';
import { ApartmentPaymentReferences1797638400012 } from '../src/database/migrations/1797638400012-ApartmentPaymentReferences';
import { OperatingQueryIndexes1797638400007 } from '../src/database/migrations/1797638400007-OperatingQueryIndexes';
import { UserSessionVersion1797638400006 } from '../src/database/migrations/1797638400006-UserSessionVersion';
import { ApartmentManagement1797552000000 } from '../src/database/migrations/1797552000000-ApartmentManagement';
import { randomUUID } from 'node:crypto';
import { NormalizeRentalRelations1797206400000 } from '../src/database/migrations/1797206400000-NormalizeRentalRelations';
import { AppDataSource } from '../src/database/data-source';

describe('首次安装和重复迁移', () => {
  beforeAll(() => AppDataSource.initialize());
  afterAll(() => AppDataSource.destroy());

  it('公寓地址迁移只拆分唯一匹配，回滚保留原文', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(
        'CREATE TEMP TABLE apartments(id uuid DEFAULT gen_random_uuid(), address text, "deletedAt" timestamptz)',
      );
      const addresses = [
        '东莞市寮步镇验收路 1 号',
        '广东省广州市天河区测试路',
        '北京市朝阳区示例路',
        '重庆市巫山县新路',
        '河南省济源市老街',
        '朝阳区验收路',
        '广东省东莞市旧路',
        '东莞市寮步镇',
      ];
      await runner.query(
        'INSERT INTO apartments(address) SELECT unnest($1::text[])',
        [addresses],
      );
      const migration = new ApartmentAddress1797638400035();
      await migration.up(runner);
      const result = await runner.query(
        'SELECT address,"provinceCode","cityCode","countyCode","addressDetail" FROM apartments ORDER BY array_position($1::text[],address)',
        [addresses],
      );
      expect(result).toEqual([
        ...[
          ['440000', '441900', '441928', '验收路 1 号'],
          ['440000', '440100', '440106', '测试路'],
          ['110000', '110100', '110105', '示例路'],
          ['500000', '500100', '500237', '新路'],
          ['410000', '419000', '419001', '老街'],
        ].map(([provinceCode, cityCode, countyCode, addressDetail], i) => ({
          address: addresses[i],
          provinceCode,
          cityCode,
          countyCode,
          addressDetail,
        })),
        ...addresses.slice(5).map((address) => ({
          address,
          provinceCode: null,
          cityCode: null,
          countyCode: null,
          addressDetail: address,
        })),
      ]);
      await migration.down(runner);
      expect(
        await runner.query(
          'SELECT address FROM apartments ORDER BY array_position($1::text[],address)',
          [addresses],
        ),
      ).toEqual(addresses.map((address) => ({ address })));
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('存量带看保留原房号，迁移可回退，删房不再删除预约', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(`
        CREATE TEMP TABLE rooms(id uuid PRIMARY KEY,"scopeId" uuid,"roomNo" text);
        CREATE TEMP TABLE leasing_visits("roomId" uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,"scopeId" uuid,phone text,"startsAt" timestamptz,"closedAt" timestamptz);
        CREATE POLICY current_apartment ON leasing_visits USING(true);
        INSERT INTO rooms SELECT gen_random_uuid(),gen_random_uuid(),'102';
        INSERT INTO leasing_visits SELECT id,"scopeId",'13800000001',now(),NULL FROM rooms;
      `);
      const migration = new VisitIntent1797638400033();
      await migration.up(runner);
      await migration.down(runner);
      expect(
        await runner.query(
          'SELECT "roomNo" FROM leasing_visits v JOIN rooms r ON v."roomId"=r.id',
        ),
      ).toEqual([{ roomNo: '102' }]);
      await migration.up(runner);
      await runner.query('DELETE FROM rooms');
      expect(
        await runner.query(
          'SELECT "originalRoomNo","roomId",phone FROM leasing_visits',
        ),
      ).toEqual([
        { originalRoomNo: '102', roomId: null, phone: '13800000001' },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('为存量和新账号分别分配登录标识，回滚保留账号', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(
        'CREATE TEMP TABLE users (id integer); INSERT INTO users VALUES (1),(2)',
      );
      const migration = new CurrentLogin1797638400032();
      await migration.up(runner);
      await runner.query('INSERT INTO users (id) VALUES (3)');
      expect(
        await runner.query(
          'SELECT count(DISTINCT "loginId")::int AS total FROM users',
        ),
      ).toEqual([{ total: 3 }]);
      await migration.down(runner);
      expect(await runner.query('SELECT * FROM users ORDER BY id')).toEqual([
        { id: 1 },
        { id: 2 },
        { id: 3 },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('预订来源扩展保留历史记录并支持回滚', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(
        'CREATE TEMP TABLE bookings (id integer); INSERT INTO bookings VALUES (1)',
      );
      const migration = new BookingSourceVisit1797638400029();
      await migration.up(runner);
      expect(await runner.query('SELECT * FROM bookings')).toEqual([
        { id: 1, sourceVisitId: null },
      ]);
      await migration.down(runner);
      expect(await runner.query('SELECT * FROM bookings')).toEqual([{ id: 1 }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('核销顺序迁移不回填旧账，同一事务内新分摊按写入顺序编号', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new AllocationOrder1797638400026();
      await runner.query(`
        CREATE SCHEMA allocation_test;
        SET LOCAL search_path TO allocation_test;
        CREATE TABLE payment_allocations (amount numeric(12,2));
        INSERT INTO payment_allocations VALUES (180),(-50)
      `);
      await migration.up(runner);
      await runner.query(
        'INSERT INTO payment_allocations (amount) VALUES (60),(100)',
      );
      expect(
        await runner.query(
          'SELECT * FROM payment_allocations ORDER BY "allocationOrder" NULLS FIRST, amount',
        ),
      ).toEqual([
        { amount: '-50.00', allocationOrder: null },
        { amount: '180.00', allocationOrder: null },
        { amount: '60.00', allocationOrder: '1' },
        { amount: '100.00', allocationOrder: '2' },
      ]);
      await migration.down(runner);
      expect(
        await runner.query('SELECT * FROM payment_allocations ORDER BY amount'),
      ).toEqual(
        ['-50.00', '60.00', '100.00', '180.00'].map((amount) => ({ amount })),
      );
      await migration.up(runner);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('个人公寓组合表与成员退出触发器可回滚并重建', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new ApartmentGroups1797638400017();
      const schema = () =>
        runner.query(`SELECT
        to_regclass('apartment_groups') IS NOT NULL AS groups,
        to_regclass('apartment_group_items') IS NOT NULL AS items,
        EXISTS (SELECT FROM pg_trigger WHERE tgrelid='apartment_members'::regclass
          AND tgname='remove_ended_group_items') AS cleanup`);
      const installed = [{ groups: true, items: true, cleanup: true }];
      expect(await schema()).toEqual(installed);
      await migration.down(runner);
      expect(await schema()).toEqual([
        { groups: false, items: false, cleanup: false },
      ]);
      await migration.up(runner);
      expect(await schema()).toEqual(installed);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('台账月报部分索引可以回滚并重建', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new LedgerReadPaths1797638400027();
      const indexes = () =>
        runner.query(
          "SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=current_schema() AND indexname IN ('ledger_deposits','ledger_base_rents') ORDER BY indexname",
        );
      const installed = await indexes();
      expect(installed).toHaveLength(2);
      await migration.down(runner);
      expect(await indexes()).toEqual([]);
      await migration.up(runner);
      expect(await indexes()).toEqual(installed);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('收款排序与待收账单索引可回滚并重建', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      const migration = new OperatingQueryIndexes1797638400007();
      const indexes = () =>
        runner.query(
          "SELECT indexname,indexdef FROM pg_indexes WHERE schemaname=current_schema() AND indexname IN ('idx_payments_paid_at_id','idx_bills_open_status') ORDER BY indexname",
        );
      const installed = await indexes();
      expect(installed).toHaveLength(2);
      await migration.down(runner);
      expect(await indexes()).toEqual([]);
      await migration.up(runner);
      expect(await indexes()).toEqual(installed);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('空库迁移后等待管理员完成向导，并提供预置费用字典', async () => {
    const state = await AppDataSource.query(
      "SELECT initialized FROM system_state WHERE key = 'default'",
    );
    expect(state).toEqual([{ initialized: false }]);
    const fees = await AppDataSource.query(
      'SELECT name FROM fee_types WHERE "deletedAt" IS NULL',
    );
    expect(fees).toHaveLength(3);
    expect(fees).toEqual(
      expect.arrayContaining([
        { name: '管理费' },
        { name: '卫生费' },
        { name: '网费' },
      ]),
    );
  });

  it('会话版本升级保留在职账号，停用账号重新启用后仍拒绝旧会话', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const migration = new UserSessionVersion1797638400006();
      await migration.down(runner);
      await runner.query(`INSERT INTO users(account, username, "passwordHash", "disabledAt") VALUES
        ('session-active','在职','fixture',NULL),('session-disabled','停用','fixture',now())`);
      await migration.up(runner);
      await runner.query(
        `UPDATE users SET "disabledAt"=NULL WHERE account='session-disabled'`,
      );
      expect(
        await runner.query(
          `SELECT account,"sessionVersion" FROM users WHERE account IN ('session-active','session-disabled') ORDER BY account`,
        ),
      ).toEqual([
        { account: 'session-active', sessionVersion: 0 },
        { account: 'session-disabled', sessionVersion: 1 },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('已隔离库升级后，冲正经办人不再引用流水，退款必须关联同公寓的账单退款', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.startTransaction();
    try {
      await runner.query(`
 UPDATE system_state SET "scopeVersion"=1;
 ALTER TABLE payments ADD UNIQUE ("scopeId",id);
 ALTER TABLE disbursements ADD UNIQUE ("scopeId",id);
 ALTER TABLE payment_refunds ADD UNIQUE ("scopeId",id);
 ALTER TABLE payments ADD FOREIGN KEY ("scopeId","reversedById") REFERENCES payments("scopeId",id);
 ALTER TABLE disbursements ADD FOREIGN KEY ("scopeId","reversedById") REFERENCES disbursements("scopeId",id);
 ALTER TABLE payments ADD FOREIGN KEY ("scopeId","refundId") REFERENCES payment_refunds("scopeId",id);`);
      await new ApartmentPaymentReferences1797638400012().up(runner);
      expect(
        await runner.query(`SELECT conname,confrelid::regclass::text AS parent FROM pg_constraint
 WHERE conrelid IN ('payments'::regclass,'disbursements'::regclass)
 AND contype='f' AND cardinality(conkey)=2`),
      ).toEqual([
        { conname: 'payments_scopeId_refundId_fkey', parent: 'bill_refunds' },
      ]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('空库直接使用当前业务字段', async () => {
    const obsolete =
      (await AppDataSource.query(`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public' AND (table_name,column_name) IN (
      ('leases','occupiedUntil'),('tenants','isPlaceholder'),('leases','keyDepositAmount'),('leases','managementFee'),('apartments','pricingMode'),('apartments','status'),('apartments','currentMasterLeaseId'),
      ('master_leases','utilityBillingMode'),('master_leases','waterUnitPrice'),('master_leases','powerUnitPrice'),('master_leases','freeRentDays'))`)) as unknown[];
    expect(obsolete).toEqual([]);
    const listing = await AppDataSource.query(`
      SELECT column_name, character_maximum_length, is_nullable FROM information_schema.columns
      WHERE table_schema='public' AND table_name='rooms' AND data_type='character varying'
        AND column_name IN ('layout','direction') ORDER BY column_name
    `);
    expect(listing).toEqual([
      {
        column_name: 'direction',
        character_maximum_length: 16,
        is_nullable: 'YES',
      },
      {
        column_name: 'layout',
        character_maximum_length: 32,
        is_nullable: 'YES',
      },
    ]);
  });

  it('数据库直接写入的空白联系信息归空，并保留真实文本', async () => {
    const rows: unknown = await AppDataSource.query(
      `INSERT INTO bookings ("contactName",phone,note) VALUES ('王女士',E' \t',' ') RETURNING "contactName",phone,note`,
    );
    expect(rows).toEqual([{ contactName: '王女士', phone: null, note: null }]);
  });

  it('旧房间、权限、递增条款和验收单无损往返，归属冲突会回滚切换', async () => {
    const runner = AppDataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const migration = new NormalizeRentalRelations1797206400000();
      await new ApartmentManagement1797552000000().down(runner);
      await migration.down(runner);
      const apartment = randomUUID(),
        room = randomUUID(),
        landlord = randomUUID(),
        contract = randomUUID();
      const checkout = randomUUID(),
        role = randomUUID(),
        settlement = randomUUID();
      const tiers = [
        { startCycle: 2, type: 'RATE', value: 0.025 },
        { startCycle: 2, type: 'AMOUNT', value: 80 },
      ];
      const fees = [
        { name: '换锁', amount: 25.5 },
        { name: '换锁', amount: 15, note: '次卧' },
      ];
      const furnishings = ['床', '空调', '床'];
      const grants = ['legacy.permission', 'bill.view'];
      await runner.query(
        'INSERT INTO apartments (id,name,address) VALUES ($1,$2,$3)',
        [apartment, '甲公寓', '测试地址'],
      );
      await runner.query(
        'INSERT INTO rooms (id,"apartmentId","roomNo",furnishings) VALUES ($1,$2,$3,$4)',
        [room, apartment, '101', furnishings],
      );
      await runner.query(
        'INSERT INTO roles (id,code,name,permissions) VALUES ($1,$2,$3,$4)',
        [role, 'legacy', '旧角色', grants],
      );
      await runner.query('INSERT INTO landlords (id,name) VALUES ($1,$2)', [
        landlord,
        '旧业主',
      ]);
      await runner.query(
        `INSERT INTO master_leases (id,"apartmentId","landlordId","rentAmount","startDate","endDate",escalations)
        VALUES ($1,$2,$3,3000,'2025-01-01','2030-01-01',$4)`,
        [contract, apartment, landlord, JSON.stringify(tiers)],
      );
      await runner.query(
        `INSERT INTO checkouts (id,"masterLeaseId",status,"extraFees") VALUES ($1,$2,'INSPECTED',$3)`,
        [checkout, contract, JSON.stringify(fees)],
      );
      await runner.query(
        'INSERT INTO settlements (id,"checkoutId","masterLeaseId") VALUES ($1,$2,$3)',
        [settlement, checkout, randomUUID()],
      );
      await runner.query('SAVEPOINT before_upgrade');
      await expect(migration.up(runner)).rejects.toThrow(
        '结算单与验收单的合同归属冲突',
      );
      await runner.query('ROLLBACK TO SAVEPOINT before_upgrade');
      expect(
        await runner.query(
          `SELECT furnishings,to_regclass('room_furnishings') AS child FROM rooms WHERE id=$1`,
          [room],
        ),
      ).toEqual([{ furnishings, child: null }]);
      await runner.query(
        'UPDATE settlements SET "masterLeaseId"=$1 WHERE id=$2',
        [contract, settlement],
      );
      await migration.up(runner);
      expect(
        await runner.query(
          'SELECT name FROM room_furnishings WHERE "roomId"=$1 ORDER BY position',
          [room],
        ),
      ).toEqual(furnishings.map((name) => ({ name })));
      expect(
        await runner.query(
          'SELECT permission FROM role_permissions WHERE "roleId"=$1 ORDER BY position',
          [role],
        ),
      ).toEqual(grants.map((permission) => ({ permission })));
      expect(
        await runner.query(
          'SELECT c."masterLeaseId" FROM settlements s JOIN checkouts c ON c.id=s."checkoutId" WHERE s.id=$1',
          [settlement],
        ),
      ).toEqual([{ masterLeaseId: contract }]);
      await migration.down(runner);
      expect(
        await runner.query(
          'SELECT escalations FROM master_leases WHERE id=$1',
          [contract],
        ),
      ).toEqual([{ escalations: tiers }]);
      expect(
        await runner.query('SELECT "extraFees" FROM checkouts WHERE id=$1', [
          checkout,
        ]),
      ).toEqual([{ extraFees: fees }]);
    } finally {
      await runner.rollbackTransaction();
      await runner.release();
    }
  });

  it('再次执行迁移时没有待执行项', async () => {
    await expect(AppDataSource.runMigrations()).resolves.toEqual([]);
  });
});
