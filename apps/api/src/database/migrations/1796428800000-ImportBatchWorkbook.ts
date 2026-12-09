import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ImportBatchWorkbook1796428800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE import_batches ADD COLUMN "sourceFile" bytea, ADD COLUMN "workbookReview" jsonb',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE import_batches DROP COLUMN "sourceFile", DROP COLUMN "workbookReview"',
    );
  }
}
