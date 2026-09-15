import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 验收单状态去除 PENDING：创建验收单的事务内会立即推进至 INSPECTED，
 * PENDING 为永不落库的瞬态。PG 不支持删除枚举值，重建枚举类型切换。
 */
export class RemoveCheckoutPendingStatus1789454805000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // 防御：历史数据不应存在 PENDING，兜底归位为 INSPECTED 保证类型切换可执行
    await runner.query(
      `UPDATE "checkouts" SET "status" = 'INSPECTED' WHERE "status" = 'PENDING'`,
    );
    await runner.query(
      `ALTER TABLE "checkouts" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await runner.query(
      `ALTER TYPE "public"."checkouts_status_enum" RENAME TO "checkouts_status_enum_old"`,
    );
    await runner.query(
      `CREATE TYPE "public"."checkouts_status_enum" AS ENUM ('INSPECTED', 'SETTLED', 'VOID')`,
    );
    await runner.query(
      `ALTER TABLE "checkouts" ALTER COLUMN "status" TYPE "public"."checkouts_status_enum" USING ("status"::text::"public"."checkouts_status_enum")`,
    );
    await runner.query(`DROP TYPE "public"."checkouts_status_enum_old"`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TYPE "public"."checkouts_status_enum" RENAME TO "checkouts_status_enum_new"`,
    );
    await runner.query(
      `CREATE TYPE "public"."checkouts_status_enum" AS ENUM ('PENDING', 'INSPECTED', 'SETTLED', 'VOID')`,
    );
    await runner.query(
      `ALTER TABLE "checkouts" ALTER COLUMN "status" TYPE "public"."checkouts_status_enum" USING ("status"::text::"public"."checkouts_status_enum")`,
    );
    await runner.query(`DROP TYPE "public"."checkouts_status_enum_new"`);
    await runner.query(
      `ALTER TABLE "checkouts" ALTER COLUMN "status" SET DEFAULT 'PENDING'`,
    );
  }
}
