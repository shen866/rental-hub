import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 数据迁移合并（单 Excel 双工作表：公寓台账 + 租约台账）：
 * - apartments 增加 code（迁入建档编号），部分唯一索引（软删后可复用编号）；
 *   不区分大小写由查询侧 LOWER 解析保证，索引本身建在原始列上；
 * - import_batches.kind 增加 MIGRATION（PG 16 支持事务内 ADD VALUE，与既有 enum 变更迁移一致），
 *   存量 TENANT_HISTORY / APARTMENT_MASTER_LEASE 值保留供历史批次记录。
 *   注：kind 列缺省保持 TENANT_HISTORY——PG 不允许在同一事务内使用新增枚举值，
 *   且服务层写入总是显式指定 kind，缺省值无实际语义。
 */
export class AddApartmentCodeAndMigrationKind1789920000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "apartments" ADD "code" varchar`);
    await runner.query(
      `CREATE UNIQUE INDEX "uq_apartments_code" ON "apartments" ("code") WHERE "code" IS NOT NULL AND "deletedAt" IS NULL`,
    );
    await runner.query(
      `ALTER TYPE "public"."import_batches_kind_enum" ADD VALUE IF NOT EXISTS 'MIGRATION'`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    // PG 不支持删除枚举值：MIGRATION 保留在枚举中（无历史批次使用时无害）
    await runner.query(`DROP INDEX "uq_apartments_code"`);
    await runner.query(`ALTER TABLE "apartments" DROP COLUMN "code"`);
  }
}
