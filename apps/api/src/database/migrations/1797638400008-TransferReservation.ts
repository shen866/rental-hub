import { MigrationInterface, QueryRunner } from 'typeorm';
export class TransferReservation1797638400008 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE lease_transfer_plans ADD COLUMN note varchar(500)',
    );
    await runner.query(
      'CREATE INDEX idx_transfer_target ON lease_transfer_plans ("targetRoomId")',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP INDEX idx_transfer_target');
    await runner.query('ALTER TABLE lease_transfer_plans DROP COLUMN note');
  }
}
