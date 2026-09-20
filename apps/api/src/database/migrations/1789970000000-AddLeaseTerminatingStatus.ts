import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 退租两阶段流程：租约新增 TERMINATING（退租中）状态——
 * 发起退租后、结算完成前租约进入该状态：停止自动出账、不参与抄表任务与房间排他，
 * 由退租流程接管；结算完成进入 TERMINATED，作废回退 ACTIVE/EXPIRED。
 * PG 枚举加值采用「改名重建」模式（与 RemoveCheckoutPendingStatus 一致）；
 * 房间排他的部分唯一索引谓词引用枚举类型，需先删后建。
 */
export class AddLeaseTerminatingStatus1789970000000 implements MigrationInterface {
  name = 'AddLeaseTerminatingStatus1789970000000';

  /** 房间排他索引（status IN ('ACTIVE','EXPIRED') 的部分唯一索引） */
  private static readonly ROOM_EXCLUSIVITY_INDEX =
    'IDX_beb5b0712c10151e609a607eac';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."${AddLeaseTerminatingStatus1789970000000.ROOM_EXCLUSIVITY_INDEX}"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."leases_status_enum" RENAME TO "leases_status_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."leases_status_enum" AS ENUM ('DRAFT', 'ACTIVE', 'TERMINATING', 'TERMINATED', 'EXPIRED', 'RENEWED')`,
    );
    // 列默认值（旧枚举字面量）无法自动转换，先摘除再重建
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "status" TYPE "public"."leases_status_enum" USING ("status"::text::"public"."leases_status_enum")`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "status" SET DEFAULT 'DRAFT'`,
    );
    await queryRunner.query(`DROP TYPE "public"."leases_status_enum_old"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "${AddLeaseTerminatingStatus1789970000000.ROOM_EXCLUSIVITY_INDEX}" ON "leases" ("roomId") WHERE status = ANY (ARRAY['ACTIVE'::leases_status_enum, 'EXPIRED'::leases_status_enum])`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."${AddLeaseTerminatingStatus1789970000000.ROOM_EXCLUSIVITY_INDEX}"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."leases_status_enum" RENAME TO "leases_status_enum_new"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."leases_status_enum" AS ENUM ('DRAFT', 'ACTIVE', 'TERMINATED', 'EXPIRED', 'RENEWED')`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "status" TYPE "public"."leases_status_enum" USING ("status"::text::"public"."leases_status_enum")`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "status" SET DEFAULT 'DRAFT'`,
    );
    await queryRunner.query(`DROP TYPE "public"."leases_status_enum_new"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "${AddLeaseTerminatingStatus1789970000000.ROOM_EXCLUSIVITY_INDEX}" ON "leases" ("roomId") WHERE status = ANY (ARRAY['ACTIVE'::leases_status_enum, 'EXPIRED'::leases_status_enum])`,
    );
  }
}
