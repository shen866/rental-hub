import { MigrationInterface, QueryRunner } from 'typeorm';

export class LeaseBillingAnchor1797638400003 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE leases ADD COLUMN "billingAnchorDate" date',
    );
    await runner.query(`
      UPDATE leases l SET "billingAnchorDate" = first.anchor
      FROM (
        SELECT DISTINCT ON (a."leaseId") a."leaseId", (a.before->>'startDate')::date AS anchor
        FROM lease_amendments a
        WHERE a.correction IS NOT NULL AND a.before->>'startDate' IS NOT NULL
          AND a.before->>'startDate' <> a.after->>'startDate'
          AND EXISTS (SELECT 1 FROM bills b WHERE b."leaseId"=a."leaseId"
            AND b.category='RENT' AND b.source IN ('INITIAL','PERIODIC') AND b."createdAt"<=a."createdAt")
        ORDER BY a."leaseId", a."createdAt", a.id
      ) first WHERE l.id=first."leaseId"
    `);
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE leases DROP COLUMN "billingAnchorDate"');
  }
}
