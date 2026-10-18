import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 拿房合同新增 TERMINATING（终止中）：强制清退任务执行期间仍占用公寓，
 * 防止终止过程中签下一份拿房合同。公寓排他部分唯一索引谓词同步纳入 TERMINATING。
 * PG 枚举加值采用「改名重建」模式（与 AddLeaseTerminatingStatus 一致）。
 */
export class AddMasterLeaseTerminatingStatus1790400000000 implements MigrationInterface {
  name = 'AddMasterLeaseTerminatingStatus1790400000000';

  private static readonly OLD_APARTMENT_INDEX =
    'IDX_5d5e6b24beafb257e74626b933';
  private static readonly APARTMENT_OCCUPYING_INDEX =
    'IDX_master_leases_apartment_occupying';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."${AddMasterLeaseTerminatingStatus1790400000000.OLD_APARTMENT_INDEX}"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."master_leases_status_enum" RENAME TO "master_leases_status_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."master_leases_status_enum" AS ENUM ('DRAFT', 'ACTIVE', 'EXPIRED', 'RENEWED', 'TERMINATING', 'TERMINATED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "status" TYPE "public"."master_leases_status_enum" USING ("status"::text::"public"."master_leases_status_enum")`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "status" SET DEFAULT 'DRAFT'`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."master_leases_status_enum_old"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "${AddMasterLeaseTerminatingStatus1790400000000.APARTMENT_OCCUPYING_INDEX}" ON "master_leases" ("apartmentId") WHERE status = ANY (ARRAY['ACTIVE'::master_leases_status_enum, 'EXPIRED'::master_leases_status_enum, 'TERMINATING'::master_leases_status_enum])`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."${AddMasterLeaseTerminatingStatus1790400000000.APARTMENT_OCCUPYING_INDEX}"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."master_leases_status_enum" RENAME TO "master_leases_status_enum_new"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."master_leases_status_enum" AS ENUM ('DRAFT', 'ACTIVE', 'EXPIRED', 'RENEWED', 'TERMINATED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "status" TYPE "public"."master_leases_status_enum" USING ("status"::text::"public"."master_leases_status_enum")`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "status" SET DEFAULT 'DRAFT'`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."master_leases_status_enum_new"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "${AddMasterLeaseTerminatingStatus1790400000000.OLD_APARTMENT_INDEX}" ON "master_leases" ("apartmentId") WHERE status = ANY (ARRAY['ACTIVE'::master_leases_status_enum, 'EXPIRED'::master_leases_status_enum])`,
    );
  }
}
