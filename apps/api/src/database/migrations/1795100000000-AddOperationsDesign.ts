import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOperationsDesign1795100000000 implements MigrationInterface {
  name = 'AddOperationsDesign1795100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "leases" SET "status" = 'VOID' WHERE "status" = 'DRAFT'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_leases_room_active" ON "leases" ("roomId")
       WHERE status IN ('PENDING_PAYMENT', 'ACTIVE', 'EXPIRED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."work_orders_type_enum" AS ENUM('REPAIR', 'CLEANING')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."work_orders_status_enum" AS ENUM('REPORTED', 'ASSIGNED', 'COMPLETED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."work_orders_costbearer_enum" AS ENUM('LANDLORD', 'TENANT')`,
    );
    await queryRunner.query(
      `CREATE TABLE "work_orders" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "roomId" uuid NOT NULL,
        "type" "public"."work_orders_type_enum" NOT NULL,
        "description" text NOT NULL,
        "assignee" character varying,
        "status" "public"."work_orders_status_enum" NOT NULL DEFAULT 'REPORTED',
        "cost" numeric(12,2) NOT NULL DEFAULT 0,
        "costBearer" "public"."work_orders_costbearer_enum",
        "expenseId" uuid,
        "billId" uuid,
        "createdById" uuid NOT NULL,
        "completedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        "organizationId" uuid,
        CONSTRAINT "PK_work_orders" PRIMARY KEY ("id"),
        CONSTRAINT "FK_work_orders_room" FOREIGN KEY ("roomId") REFERENCES "rooms"("id")
      )`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."bills_source_enum" ADD VALUE 'WORK_ORDER'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."bill_items_category_enum" ADD VALUE 'REPAIR'`,
    );
    for (const table of [
      'apartments',
      'rooms',
      'landlords',
      'tenants',
      'master_leases',
      'leases',
      'bills',
      'payments',
      'expenses',
      'deposits',
      'landlord_deposits',
    ])
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD "organizationId" uuid`,
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of [
      'landlord_deposits',
      'deposits',
      'expenses',
      'payments',
      'bills',
      'leases',
      'master_leases',
      'tenants',
      'landlords',
      'rooms',
      'apartments',
    ])
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP COLUMN "organizationId"`,
      );
    await queryRunner.query(`DROP TABLE "work_orders"`);
    await queryRunner.query(`DROP TYPE "public"."work_orders_costbearer_enum"`);
    await queryRunner.query(`DROP TYPE "public"."work_orders_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."work_orders_type_enum"`);
  }
}
