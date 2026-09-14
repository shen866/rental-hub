import { MigrationInterface, QueryRunner } from 'typeorm';

/** 仅通过来源记录直接关联回填批次，不再用房间号猜测历史任务归属。 */
export class ImportRevisions1789330000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "meter_readings" ADD "deletedAt" timestamp`,
    );
    await runner.query(
      `CREATE TABLE "import_sources" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), name varchar NOT NULL UNIQUE)`,
    );
    await runner.query(
      `INSERT INTO "import_sources" (name) SELECT DISTINCT "sourceName" FROM "import_records"`,
    );
    await runner.query(
      `ALTER TABLE "import_records" ADD "sourceId" uuid, ADD active boolean NOT NULL DEFAULT true`,
    );
    await runner.query(
      `UPDATE "import_records" r SET "sourceId" = s.id FROM "import_sources" s WHERE s.name = r."sourceName"`,
    );
    await runner.query(`DROP INDEX "IDX_import_record_source"`);
    await runner.query(
      `CREATE UNIQUE INDEX "IDX_import_record_source" ON "import_records" ("sourceName", "apartmentId", kind, "externalRef") WHERE active = true`,
    );
    await runner.query(
      `CREATE TABLE "import_links" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "batchId" uuid NOT NULL, "recordId" uuid NOT NULL, "leaseId" uuid)`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_import_link_batch_record" ON "import_links" ("batchId", "recordId")`,
    );
    await runner.query(
      `INSERT INTO "import_links" ("batchId", "recordId", "leaseId") SELECT r."batchId"::uuid, r.id, CASE WHEN r.kind = 'lease' THEN r."entityId"::uuid WHEN r.kind = 'bill' THEN b."leaseId"::uuid WHEN r.kind = 'reading' THEN m."leaseId"::uuid END FROM "import_records" r LEFT JOIN bills b ON r.kind = 'bill' AND b.id::text = r."entityId" LEFT JOIN meter_readings m ON r.kind = 'reading' AND m.id::text = r."entityId"`,
    );
    await runner.query(
      `CREATE TABLE "import_revisions" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "leaseId" uuid NOT NULL, version integer NOT NULL, action varchar NOT NULL, "operatorId" uuid NOT NULL, reason varchar NOT NULL, "before" jsonb NOT NULL, "after" jsonb NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
    await runner.query(
      `CREATE INDEX "IDX_import_revision_lease" ON "import_revisions" ("leaseId", "createdAt")`,
    );
  }
  down(): Promise<void> {
    return Promise.reject(new Error('来源及纠错记录需保留，请使用向前修复'));
  }
}
