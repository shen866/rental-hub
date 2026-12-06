import { MigrationInterface, QueryRunner } from 'typeorm';

/** 一张工单至多生成一张应付，由应付记录来源。 */
export class WorkOrderExpenseSources1797465600001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE expenses ADD COLUMN "sourceWorkOrderId" uuid REFERENCES maintenance_work_orders(id);
      CREATE UNIQUE INDEX uq_expenses_source_work_order ON expenses ("sourceWorkOrderId") WHERE "sourceWorkOrderId" IS NOT NULL;
      ALTER TABLE maintenance_work_orders DROP COLUMN "expenseId";
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE maintenance_work_orders ADD COLUMN "expenseId" uuid;
      ALTER TABLE expenses DROP COLUMN "sourceWorkOrderId";
    `);
  }
}
