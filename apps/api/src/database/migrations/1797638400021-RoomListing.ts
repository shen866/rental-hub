import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RoomListing1797638400021 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE rooms ADD COLUMN layout varchar(32), ADD COLUMN direction varchar(16)',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE rooms DROP COLUMN direction, DROP COLUMN layout',
    );
  }
}
