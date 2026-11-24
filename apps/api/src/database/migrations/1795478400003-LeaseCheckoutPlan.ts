import { MigrationInterface, QueryRunner } from 'typeorm';

export class LeaseCheckoutPlan1795478400003 implements MigrationInterface {
  /** 保留历史验收单，并把尚未完成的退租移入新流程。 */
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE leases ADD COLUMN "checkoutPlan" jsonb');
    await runner.query(`
      WITH pending AS (
        SELECT DISTINCT ON ("leaseId")
          "leaseId", "terminateDate", "terminationReason"
        FROM checkouts
        WHERE status = 'INSPECTED' AND "leaseId" IS NOT NULL
        ORDER BY "leaseId", "createdAt" DESC, id DESC
      )
      UPDATE leases AS lease
      SET "checkoutPlan" = jsonb_build_object(
        'terminateDate', COALESCE(pending."terminateDate", (now() AT TIME ZONE 'Asia/Shanghai')::date),
        'terminationReason', pending."terminationReason"
      )
      FROM pending
      WHERE lease.id = pending."leaseId" AND lease.status = 'TERMINATING'
    `);
    await runner.query(`
      UPDATE checkouts SET status = 'VOID'
      FROM leases
      WHERE checkouts."leaseId" = leases.id
        AND checkouts.status = 'INSPECTED'
        AND leases.status = 'TERMINATING'
        AND leases."checkoutPlan" IS NOT NULL
    `);
    await runner.query(`
      UPDATE leases
      SET status = CASE
        WHEN "endDate" < (now() AT TIME ZONE 'Asia/Shanghai')::date
          THEN 'EXPIRED'::leases_status_enum
        ELSE 'ACTIVE'::leases_status_enum
      END
      WHERE status = 'TERMINATING'
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE leases DROP COLUMN "checkoutPlan"');
  }
}
