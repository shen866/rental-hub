import { MigrationInterface, QueryRunner } from 'typeorm';

export class ImportBulkResults1789340000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "import_bulk_results" (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "runId" uuid NOT NULL, "leaseId" uuid NOT NULL, "operatorId" uuid NOT NULL, action varchar NOT NULL, status varchar NOT NULL, error varchar, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
    await runner.query(
      `CREATE INDEX "IDX_import_bulk_run" ON "import_bulk_results" ("runId", "createdAt")`,
    );
  }
  down(): Promise<void> {
    return Promise.reject(new Error('批量操作记录需保留，请使用向前修复'));
  }
}
