import { MigrationInterface, QueryRunner } from 'typeorm';

export class ManagementHandover1795478400002 implements MigrationInterface {
  /** 交割与在途出账锁定同一合同，保证确认后的经营账不再新增。 */
  async up(runner: QueryRunner) {
    await runner.query(
      "ALTER TYPE leases_status_enum ADD VALUE IF NOT EXISTS 'HANDED_OVER'",
    );
    await runner.query(`CREATE TABLE management_handovers (
      "masterLeaseId" uuid PRIMARY KEY REFERENCES master_leases(id), recipient text NOT NULL,
      note text NOT NULL, "operatorId" uuid NOT NULL REFERENCES users(id), "handedOverAt" timestamptz NOT NULL, leases jsonb NOT NULL)`);
    await runner.query(`CREATE FUNCTION prevent_handed_over_billing() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE lease_status text;
      BEGIN
        IF TG_TABLE_NAME = 'bills' THEN
          SELECT status::text INTO lease_status FROM leases WHERE id = NEW."leaseId"::uuid FOR SHARE;
          IF lease_status = 'HANDED_OVER' THEN RAISE EXCEPTION '租约已交割，不能出账'; END IF;
        ELSIF NEW."masterLeaseId" IS NOT NULL THEN
          PERFORM id FROM master_leases WHERE id = NEW."masterLeaseId" FOR SHARE;
          IF EXISTS (SELECT 1 FROM management_handovers WHERE "masterLeaseId" = NEW."masterLeaseId")
          THEN RAISE EXCEPTION '拿房合同已交割，不能出账'; END IF;
        END IF;
        RETURN NEW;
      END; $$`);
    for (const table of ['bills', 'expenses'])
      await runner.query(
        `CREATE TRIGGER prevent_handed_over_billing BEFORE INSERT ON "${table}" FOR EACH ROW EXECUTE FUNCTION prevent_handed_over_billing()`,
      );
  }

  async down(runner: QueryRunner) {
    for (const table of ['bills', 'expenses'])
      await runner.query(
        `DROP TRIGGER prevent_handed_over_billing ON "${table}"`,
      );
    await runner.query('DROP FUNCTION prevent_handed_over_billing()');
    await runner.query('DROP TABLE management_handovers');
  }
}
