import { MigrationInterface, QueryRunner } from 'typeorm';

/** 新应付持有来源工单。旧版工单关联继续可读，切换版本时无需停写或搬迁历史记录。 */
export class WorkOrderExpenseSources1797465600001 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE expenses ADD COLUMN "sourceWorkOrderId" uuid REFERENCES maintenance_work_orders(id);
      CREATE UNIQUE INDEX uq_expenses_source_work_order ON expenses ("sourceWorkOrderId") WHERE "sourceWorkOrderId" IS NOT NULL;
      CREATE VIEW work_order_expense_sources AS
        SELECT "sourceWorkOrderId" AS "workOrderId", id AS "expenseId" FROM expenses WHERE "sourceWorkOrderId" IS NOT NULL
        UNION ALL
        SELECT w.id, w."expenseId" FROM maintenance_work_orders w
        WHERE w."expenseId" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM expenses e WHERE e."sourceWorkOrderId"=w.id);
      CREATE FUNCTION mirror_work_order_expense() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE maintenance_work_orders SET "expenseId"=NEW.id WHERE id=NEW."sourceWorkOrderId";
        RETURN NEW;
      END $$;
      CREATE TRIGGER mirror_work_order_expense AFTER INSERT OR UPDATE OF "sourceWorkOrderId" ON expenses
        FOR EACH ROW WHEN (NEW."sourceWorkOrderId" IS NOT NULL) EXECUTE FUNCTION mirror_work_order_expense();
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TRIGGER mirror_work_order_expense ON expenses;
      DROP FUNCTION mirror_work_order_expense();
      DROP VIEW work_order_expense_sources;
      ALTER TABLE expenses DROP COLUMN "sourceWorkOrderId";
    `);
  }
}
