import { MigrationInterface, QueryRunner } from 'typeorm';

export class AlignBusinessDesign1795000000000 implements MigrationInterface {
  name = 'AlignBusinessDesign1795000000000';

  /** 将旧模型一次性归并到首款生效、双向计费模式和独立账期模型。 */
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_pricingmode_enum" AS ENUM('UTILITY_MARGIN', 'MANAGEMENT_FEE')`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ADD "pricingMode" "public"."apartments_pricingmode_enum" NOT NULL DEFAULT 'MANAGEMENT_FEE'`,
    );
    await queryRunner.query(
      `UPDATE "apartments" SET "pricingMode" = 'UTILITY_MARGIN'`,
    );
    await queryRunner.query(
      `ALTER TABLE "tenants" ADD "emergencyContact" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_state" ADD "billingLeadDays" integer NOT NULL DEFAULT 7`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD "paymentDay" integer NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `UPDATE "master_leases" SET "paymentDay" = EXTRACT(DAY FROM "startDate")`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."master_leases_status_enum" ADD VALUE 'VOID'`,
    );

    await queryRunner.query(`ALTER TABLE "leases" ADD "masterLeaseId" uuid`);
    await queryRunner.query(
      `ALTER TABLE "leases" ADD "paymentDay" integer NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ADD "managementFee" numeric(12,2) NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ADD "reservedUntil" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `UPDATE "leases" SET "paymentDay" = EXTRACT(DAY FROM "startDate")`,
    );
    await queryRunner.query(
      `UPDATE "leases" l SET "managementFee" = totals.amount FROM (
        SELECT "leaseId", SUM(amount) AS amount FROM "lease_fees"
        WHERE "deletedAt" IS NULL AND (type = 'MANAGEMENT' OR name = '管理费')
        GROUP BY "leaseId"
      ) totals WHERE l.id = totals."leaseId"`,
    );
    await queryRunner.query(
      `DELETE FROM "lease_fees" WHERE type = 'MANAGEMENT' OR name = '管理费'`,
    );
    await queryRunner.query(
      `UPDATE "leases" l SET "masterLeaseId" = contracts.id FROM "rooms" r
       JOIN LATERAL (
         SELECT ml.id FROM "master_leases" ml
         WHERE ml."apartmentId" = r."apartmentId" AND ml."deletedAt" IS NULL
         ORDER BY ml."startDate" DESC, ml."createdAt" DESC LIMIT 1
       ) contracts ON true
       WHERE l."roomId" = r.id AND l."masterLeaseId" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "masterLeaseId" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ADD CONSTRAINT "FK_leases_master_lease"
       FOREIGN KEY ("masterLeaseId") REFERENCES "master_leases"("id")`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."leases_status_enum" ADD VALUE 'PENDING_PAYMENT'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."leases_status_enum" ADD VALUE 'TERMINATED_EARLY'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."leases_status_enum" ADD VALUE 'VOID'`,
    );
    const roomIndexes = (await queryRunner.query(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
       AND tablename = 'leases' AND indexdef LIKE 'CREATE UNIQUE INDEX%("roomId")%'`,
    )) as Array<{ indexname: string }>;
    for (const { indexname } of roomIndexes)
      await queryRunner.query(`DROP INDEX IF EXISTS "${indexname}"`);
    await queryRunner.query(
      `ALTER TABLE "rooms" ADD "vacantSince" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ADD "reservedUntil" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ADD "shareRatio" numeric(10,6) NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `UPDATE "rooms" r SET "shareRatio" = 1.0 / counts.count FROM (
        SELECT "apartmentId", COUNT(*) AS count FROM "rooms"
        WHERE "deletedAt" IS NULL GROUP BY "apartmentId"
      ) counts WHERE r."apartmentId" = counts."apartmentId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ALTER COLUMN "status" TYPE character varying`,
    );
    await queryRunner.query(`DROP TYPE "public"."rooms_status_enum"`);
    await queryRunner.query(
      `CREATE TYPE "public"."rooms_status_enum" AS ENUM(
        'PENDING_HANDOVER', 'VACANT', 'RESERVED', 'OCCUPIED', 'PREPARING', 'EXITED'
      )`,
    );
    await queryRunner.query(
      `UPDATE "rooms" SET "status" = 'PREPARING' WHERE "status" = 'MAINTENANCE'`,
    );
    await queryRunner.query(
      `UPDATE "rooms" SET "status" = 'VACANT' WHERE "status" = 'SELF_USE'`,
    );
    await queryRunner.query(
      `UPDATE "rooms" r SET "status" = 'PENDING_HANDOVER' FROM "apartments" a
       WHERE r."apartmentId" = a.id AND r."status" = 'VACANT'
       AND a."status" IN ('DRAFT', 'PENDING_DELIVERY', 'DELIVERY_OVERDUE')`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ALTER COLUMN "status" TYPE "public"."rooms_status_enum"
       USING "status"::text::"public"."rooms_status_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "rooms" ALTER COLUMN "status" SET DEFAULT 'VACANT'`,
    );

    await queryRunner.query(`ALTER TABLE "bills" ADD "periodStart" date`);
    await queryRunner.query(`UPDATE "bills" SET "periodStart" = "billingDate"`);
    await queryRunner.query(
      `ALTER TABLE "bills" ALTER COLUMN "periodStart" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."bills_status_enum" ADD VALUE 'PARTIAL'`,
    );
    await queryRunner.query(`ALTER TABLE "expenses" ADD "periodStart" date`);
    await queryRunner.query(
      `UPDATE "expenses" SET "periodStart" = "billingDate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ALTER COLUMN "periodStart" SET NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "expenses" DROP COLUMN "periodStart"`);
    await queryRunner.query(`ALTER TABLE "bills" DROP COLUMN "periodStart"`);
    await queryRunner.query(`ALTER TABLE "rooms" DROP COLUMN "shareRatio"`);
    await queryRunner.query(`ALTER TABLE "rooms" DROP COLUMN "reservedUntil"`);
    await queryRunner.query(`ALTER TABLE "rooms" DROP COLUMN "vacantSince"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_leases_room_active"`);
    await queryRunner.query(
      `ALTER TABLE "leases" DROP CONSTRAINT "FK_leases_master_lease"`,
    );
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "reservedUntil"`);
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "managementFee"`);
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "paymentDay"`);
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "masterLeaseId"`);
    await queryRunner.query(
      `ALTER TABLE "system_state" DROP COLUMN "billingLeadDays"`,
    );
    await queryRunner.query(
      `ALTER TABLE "tenants" DROP COLUMN "emergencyContact"`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" DROP COLUMN "paymentDay"`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" DROP COLUMN "pricingMode"`,
    );
    await queryRunner.query(`DROP TYPE "public"."apartments_pricingmode_enum"`);
  }
}
