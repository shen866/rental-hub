import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ActiveLandlordPhone1795478400009 implements MigrationInterface {
  async up(query: QueryRunner) {
    await query.query(`CREATE UNIQUE INDEX "UQ_landlords_active_phone"
      ON landlords (phone) WHERE "deletedAt" IS NULL AND phone <> ''`);
  }

  async down(query: QueryRunner) {
    await query.query('DROP INDEX "UQ_landlords_active_phone"');
  }
}
