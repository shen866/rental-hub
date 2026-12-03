import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ApartmentUtilityRates1796515200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`ALTER TABLE apartments
      ADD COLUMN "defaultWaterUnitPrice" numeric(10,2),
      ADD COLUMN "defaultPowerUnitPrice" numeric(10,2)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`ALTER TABLE apartments
      DROP COLUMN "defaultWaterUnitPrice",
      DROP COLUMN "defaultPowerUnitPrice"`);
  }
}
