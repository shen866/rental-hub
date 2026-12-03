import type { MigrationInterface, QueryRunner } from 'typeorm';

export class OpeningExpenseSource1796947200001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE expenses ADD COLUMN "openingSourceId" varchar',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE expenses DROP COLUMN "openingSourceId"');
  }
}
