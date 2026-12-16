import type { MigrationInterface, QueryRunner } from 'typeorm';

const scopedTables = [
  'apartments',
  'rooms',
  'master_leases',
  'apartment_management',
  'room_furnishings',
  'room_operating_history',
];

/** 存量单组织库只安装策略，公寓专用库由迁移账号单独启用。 */
export class ApartmentRuntime1797638400010 implements MigrationInterface {
  /** 身份入口仅能跨寓读取标识摘要，业务视图在启用时改用调用者权限。 */
  async up(runner: QueryRunner) {
    await runner.query(`CREATE VIEW apartment_directory WITH (security_barrier=true) AS
      SELECT id,name,address,"deletedAt" FROM apartments WHERE "deletedAt" IS NULL`);
    for (const table of scopedTables) {
      const column = table === 'apartments' ? 'id' : '"apartmentId"';
      const condition = ['room_furnishings', 'room_operating_history'].includes(
        table,
      )
        ? 'EXISTS(SELECT FROM rooms r WHERE r.id="roomId")'
        : `${column}=NULLIF(current_setting('app.apartment_id',true),'')::uuid`;
      await runner.query(
        `CREATE POLICY current_apartment ON ${table} USING (${condition}) WITH CHECK (${condition})`,
      );
    }
    await runner.query(`ALTER TABLE apartment_members ADD COLUMN "canManageMembers" boolean NOT NULL DEFAULT false;
      ALTER TABLE apartment_invitations ADD COLUMN "inviterVersion" integer NOT NULL DEFAULT 0;
      ALTER TABLE apartment_access ADD COLUMN "suspendedAt" timestamptz;
      CREATE TABLE apartment_service_breaks (
        "apartmentId" uuid NOT NULL REFERENCES apartment_access, "accessVersion" int NOT NULL,
        "suspendedAt" timestamptz NOT NULL, "restoredAt" timestamptz NOT NULL,
        PRIMARY KEY ("apartmentId","accessVersion")
      )`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`DO $$ BEGIN IF EXISTS(SELECT FROM system_state WHERE "apartmentMode") THEN
      RAISE EXCEPTION '已启用公寓隔离，不可降级'; END IF; END $$;
      DROP TABLE apartment_service_breaks;
      ALTER TABLE apartment_access DROP COLUMN "suspendedAt";
      ALTER TABLE apartment_members DROP COLUMN "canManageMembers";
      ALTER TABLE apartment_invitations DROP COLUMN "inviterVersion";
      DROP VIEW apartment_directory`);
    for (const table of scopedTables)
      await runner.query(`DROP POLICY current_apartment ON ${table}`);
  }
}
