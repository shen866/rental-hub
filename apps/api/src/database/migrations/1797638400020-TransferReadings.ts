import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TransferReadings1797638400020 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE lease_transfer_plans
      ADD COLUMN "initialWaterReading" numeric(14,2) CHECK ("initialWaterReading" >= 0),
      ADD COLUMN "initialPowerReading" numeric(14,2) CHECK ("initialPowerReading" >= 0)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE lease_transfer_plans
      DROP COLUMN "initialWaterReading", DROP COLUMN "initialPowerReading"`);
  }
}
