import { MigrationInterface, QueryRunner } from 'typeorm';

export class ContractRentChanges1797638400001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE leases ADD COLUMN "rentChanges" jsonb NOT NULL DEFAULT '[]';
      ALTER TABLE master_leases ADD COLUMN "rentChanges" jsonb NOT NULL DEFAULT '[]';
      ALTER TABLE master_leases ADD COLUMN "rentCorrections" jsonb NOT NULL DEFAULT '[]';
      ALTER TABLE expenses ADD COLUMN "adjustsExpenseId" uuid REFERENCES expenses(id) ON DELETE CASCADE;
      CREATE INDEX "IDX_expenses_adjustsExpenseId" ON expenses ("adjustsExpenseId");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX "IDX_expenses_adjustsExpenseId";
      ALTER TABLE expenses DROP COLUMN "adjustsExpenseId";
      ALTER TABLE master_leases DROP COLUMN "rentCorrections", DROP COLUMN "rentChanges";
      ALTER TABLE leases DROP COLUMN "rentChanges";
    `);
  }
}
