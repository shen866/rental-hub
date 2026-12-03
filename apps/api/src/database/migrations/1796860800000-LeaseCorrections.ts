import { MigrationInterface, QueryRunner } from 'typeorm';

export class LeaseCorrections1796860800000 implements MigrationInterface {
  /** 按旧出账时使用的合同版本补齐来源，原账金额和流水继续沿用。 */
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE lease_amendments ADD COLUMN correction jsonb;
      ALTER TABLE leases ADD COLUMN "termsVersionId" uuid;
      ALTER TABLE bills ADD COLUMN "termsVersionId" uuid, ADD COLUMN "correctionId" uuid,
        ADD COLUMN "addedFeeName" text, ADD COLUMN "meterUnitPrice" numeric(10,2), ADD COLUMN "meterCycleMonths" integer;
      UPDATE lease_amendments a SET
        before = jsonb_build_object('note',l.note) || a.before,
        after = jsonb_build_object('note',l.note) || a.after
        FROM leases l WHERE l.id = a."leaseId" AND (NOT a.before ? 'note' OR NOT a.after ? 'note');
      UPDATE leases l SET "termsVersionId" = (SELECT a.id FROM lease_amendments a
        WHERE a."leaseId" = l.id ORDER BY a."createdAt" DESC, a.id DESC LIMIT 1);
      WITH versions AS (
        SELECT b.id, (SELECT a.id FROM lease_amendments a WHERE a."leaseId" = b."leaseId"
          AND a."createdAt" <= b."createdAt" ORDER BY a."createdAt" DESC, a.id DESC LIMIT 1) AS version,
          (SELECT a.before FROM lease_amendments a WHERE a."leaseId" = b."leaseId"
          AND a."createdAt" > b."createdAt" ORDER BY a."createdAt", a.id LIMIT 1) AS terms
        FROM bills b WHERE b.source IN ('INITIAL','PERIODIC')
      )
      UPDATE bills b SET "termsVersionId" = v.version,
        "meterUnitPrice" = CASE b."meterType" WHEN 'WATER' THEN COALESCE((v.terms->>'waterUnitPrice')::numeric, l."waterUnitPrice")
          WHEN 'POWER' THEN COALESCE((v.terms->>'powerUnitPrice')::numeric, l."powerUnitPrice") END,
        "meterCycleMonths" = CASE WHEN b."meterType" IS NOT NULL THEN CASE COALESCE(v.terms->>'rentCycle', l."rentCycle"::text)
          WHEN 'QUARTERLY' THEN 3 WHEN 'YEARLY' THEN 12 ELSE 1 END END
        FROM versions v, leases l WHERE b.id = v.id AND b."leaseId" = l.id;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE bills DROP COLUMN "termsVersionId", DROP COLUMN "correctionId",
      DROP COLUMN "addedFeeName", DROP COLUMN "meterUnitPrice", DROP COLUMN "meterCycleMonths";
      ALTER TABLE leases DROP COLUMN "termsVersionId"; ALTER TABLE lease_amendments DROP COLUMN correction;`);
  }
}
