import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ApartmentPin1797638400016 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE apartment_members ADD COLUMN pinned boolean NOT NULL DEFAULT false',
    );
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE apartment_members DROP COLUMN pinned');
  }
}
