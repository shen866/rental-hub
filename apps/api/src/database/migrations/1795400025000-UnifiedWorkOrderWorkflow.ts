import { MigrationInterface, QueryRunner } from 'typeorm';

export class UnifiedWorkOrderWorkflow1795400025000 implements MigrationInterface {
  /** 清除旧工单及兼容结构，建立仅含执行、验收、完成三状态的统一流程。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE maintenance_work_orders
        ADD COLUMN IF NOT EXISTS "assigneeId" uuid,
        ADD COLUMN IF NOT EXISTS "affectsRental" boolean DEFAULT false,
        ADD COLUMN IF NOT EXISTS "expectedCompletionAt" timestamptz DEFAULT (now() + interval '7 days'),
        ADD COLUMN IF NOT EXISTS "acceptedById" uuid,
        ADD COLUMN IF NOT EXISTS "acceptedAt" timestamptz;
      ALTER TABLE system_state
        ADD COLUMN IF NOT EXISTS "skipWorkOrderAcceptance" boolean DEFAULT false;

      DROP TRIGGER IF EXISTS project_work_order_state ON maintenance_work_orders;
      DROP TRIGGER IF EXISTS project_new_work_order_rooms ON work_order_rooms;
      ALTER TABLE maintenance_work_orders
        DROP CONSTRAINT IF EXISTS work_orders_valid_schedule,
        DROP CONSTRAINT IF EXISTS work_orders_unified_workflow,
        DROP CONSTRAINT IF EXISTS work_order_assignee_fk,
        DROP CONSTRAINT IF EXISTS work_order_acceptor_fk;
      DROP TABLE IF EXISTS work_orders, renovations;
      DROP FUNCTION IF EXISTS mirror_legacy_work_order();
      DROP FUNCTION IF EXISTS mirror_legacy_renovation();
      DROP FUNCTION IF EXISTS project_new_work_order_rooms();
      DROP FUNCTION IF EXISTS project_work_order_state();

      DELETE FROM maintenance_work_orders;
      DROP INDEX IF EXISTS work_orders_active_renovation_dates;
      DROP INDEX IF EXISTS work_orders_rental_impact;
      ALTER TABLE maintenance_work_orders
        DROP COLUMN IF EXISTS "costBearer",
        DROP COLUMN IF EXISTS "billId",
        DROP COLUMN IF EXISTS "startDate",
        DROP COLUMN IF EXISTS "endDate",
        ALTER COLUMN status DROP DEFAULT,
        ALTER COLUMN status TYPE text;
      DROP TYPE maintenance_work_orders_status_enum;
      CREATE TYPE maintenance_work_orders_status_enum AS ENUM (
        'IN_PROGRESS', 'PENDING_ACCEPTANCE', 'COMPLETED'
      );
      ALTER TABLE maintenance_work_orders
        ALTER COLUMN status TYPE maintenance_work_orders_status_enum
          USING status::maintenance_work_orders_status_enum,
        ALTER COLUMN status SET DEFAULT 'IN_PROGRESS'::maintenance_work_orders_status_enum,
        ADD CONSTRAINT work_order_assignee_fk
          FOREIGN KEY ("assigneeId") REFERENCES users(id) ON DELETE SET NULL,
        ADD CONSTRAINT work_order_acceptor_fk
          FOREIGN KEY ("acceptedById") REFERENCES users(id) ON DELETE SET NULL;

      DROP TYPE IF EXISTS work_orders_costbearer_enum;
      DROP TYPE IF EXISTS work_orders_status_enum;
      DROP TYPE IF EXISTS work_orders_type_enum;
      DROP TYPE IF EXISTS renovations_status_enum;
      CREATE INDEX IF NOT EXISTS work_orders_rental_impact
        ON maintenance_work_orders (status, "affectsRental")
        WHERE "affectsRental" = true;
    `);
  }

  async down(): Promise<void> {}
}
