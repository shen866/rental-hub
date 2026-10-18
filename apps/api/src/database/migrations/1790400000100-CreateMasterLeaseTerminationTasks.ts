import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 强制清退后台任务：任务表 + 逐租约步骤表。
 * 同一拿房合同仅允许一个 PENDING/RUNNING 任务（部分唯一索引），
 * 步骤以 (taskId, stepKey) 唯一，重试从失败步骤继续。
 */
export class CreateMasterLeaseTerminationTasks1790400000100 implements MigrationInterface {
  name = 'CreateMasterLeaseTerminationTasks1790400000100';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."master_lease_termination_tasks_status_enum" AS ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "master_lease_termination_tasks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "masterLeaseId" uuid NOT NULL,
        "status" "public"."master_lease_termination_tasks_status_enum" NOT NULL DEFAULT 'PENDING',
        "currentStep" character varying,
        "request" jsonb NOT NULL,
        "operatorId" uuid NOT NULL,
        "error" text,
        "startedAt" timestamp with time zone,
        "completedAt" timestamp with time zone,
        "checkoutId" uuid,
        "settlementId" uuid,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_master_lease_termination_tasks" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_master_lease_termination_tasks_active" ON "master_lease_termination_tasks" ("masterLeaseId") WHERE status IN ('PENDING','RUNNING')`,
    );

    await queryRunner.query(
      `CREATE TYPE "public"."master_lease_termination_task_steps_type_enum" AS ENUM('LEASE', 'MASTER_LEASE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."master_lease_termination_task_steps_status_enum" AS ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "master_lease_termination_task_steps" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "taskId" uuid NOT NULL,
        "stepKey" character varying NOT NULL,
        "stepType" "public"."master_lease_termination_task_steps_type_enum" NOT NULL,
        "leaseId" uuid,
        "roomNo" character varying,
        "status" "public"."master_lease_termination_task_steps_status_enum" NOT NULL DEFAULT 'PENDING',
        "checkoutId" uuid,
        "error" text,
        "startedAt" timestamp with time zone,
        "completedAt" timestamp with time zone,
        "createdAt" timestamp NOT NULL DEFAULT now(),
        "updatedAt" timestamp NOT NULL DEFAULT now(),
        CONSTRAINT "PK_master_lease_termination_task_steps" PRIMARY KEY ("id")
      )`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_master_lease_termination_steps_task_key" ON "master_lease_termination_task_steps" ("taskId", "stepKey")`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_lease_termination_task_steps" ADD CONSTRAINT "FK_master_lease_termination_steps_task" FOREIGN KEY ("taskId") REFERENCES "master_lease_termination_tasks"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "master_lease_termination_task_steps" DROP CONSTRAINT "FK_master_lease_termination_steps_task"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_master_lease_termination_steps_task_key"`,
    );
    await queryRunner.query(`DROP TABLE "master_lease_termination_task_steps"`);
    await queryRunner.query(
      `DROP TYPE "public"."master_lease_termination_task_steps_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."master_lease_termination_task_steps_type_enum"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_master_lease_termination_tasks_active"`,
    );
    await queryRunner.query(`DROP TABLE "master_lease_termination_tasks"`);
    await queryRunner.query(
      `DROP TYPE "public"."master_lease_termination_tasks_status_enum"`,
    );
  }
}
