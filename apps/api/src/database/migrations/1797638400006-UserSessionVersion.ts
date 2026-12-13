import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserSessionVersion1797638400006 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE users ADD COLUMN "sessionVersion" integer NOT NULL DEFAULT 0',
    );
    await runner.query(
      'UPDATE users SET "sessionVersion" = 1 WHERE "disabledAt" IS NOT NULL',
    );
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE users DROP COLUMN "sessionVersion"');
  }
}
