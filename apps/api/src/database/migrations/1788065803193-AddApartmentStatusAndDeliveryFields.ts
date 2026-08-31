import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddApartmentStatusAndDeliveryFields1788065803193 implements MigrationInterface {
  name = 'AddApartmentStatusAndDeliveryFields1788065803193';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_status_enum" AS ENUM('DRAFT','PENDING_DELIVERY','DELIVERY_OVERDUE','DELIVERED','TERMINATED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_operation_status_enum" AS ENUM('NORMAL','RENOVATING')`,
    );

    await queryRunner.query(
      `ALTER TABLE "apartments" ADD "status" "public"."apartments_status_enum" NOT NULL DEFAULT 'DRAFT'`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ADD "operationStatus" "public"."apartments_operation_status_enum" NOT NULL DEFAULT 'NORMAL'`,
    );

    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD "deliveryDate" date`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD "deliveredAt" TIMESTAMP WITH TIME ZONE`,
    );

    // 历史数据回填：已绑定生效拿房合同的公寓保守视为已交付
    await queryRunner.query(
      `UPDATE "apartments" SET "status" = 'DELIVERED' WHERE "currentMasterLeaseId" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "master_leases" DROP COLUMN "deliveredAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" DROP COLUMN "deliveryDate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" DROP COLUMN "operationStatus"`,
    );
    await queryRunner.query(`ALTER TABLE "apartments" DROP COLUMN "status"`);
    await queryRunner.query(
      `DROP TYPE "public"."apartments_operation_status_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."apartments_status_enum"`);
  }
}
