import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CurrentLogin1797638400032 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE users ADD COLUMN "loginId" uuid NOT NULL DEFAULT gen_random_uuid()',
    );
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE users DROP COLUMN "loginId"');
  }
}
