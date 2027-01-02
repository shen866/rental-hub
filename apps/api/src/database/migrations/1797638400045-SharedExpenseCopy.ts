import type { MigrationInterface, QueryRunner } from 'typeorm';
export class SharedExpenseCopy1797638400045 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query('ALTER TABLE expenses ADD COLUMN "sharedCopy" text');
  }
  async down(r: QueryRunner) {
    await r.query('ALTER TABLE expenses DROP COLUMN "sharedCopy"');
  }
}
