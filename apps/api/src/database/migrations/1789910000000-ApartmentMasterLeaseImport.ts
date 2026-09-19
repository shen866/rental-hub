import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 公寓迁入（公寓 + 拿房合同中途接管）：
 * - import_batches 增加 kind 区分迁入类型（存量行回填 TENANT_HISTORY）；
 * - master_leases 增加 billingFromDate（接管出账起点，仅数据迁移写入；其前不生成应付）。
 */
export class ApartmentMasterLeaseImport1789910000000 implements MigrationInterface {
  name = 'ApartmentMasterLeaseImport1789910000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TYPE "public"."import_batches_kind_enum" AS ENUM('TENANT_HISTORY', 'APARTMENT_MASTER_LEASE')`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD "kind" "public"."import_batches_kind_enum" NOT NULL DEFAULT 'TENANT_HISTORY'`,
    );
    await runner.query(
      `ALTER TABLE "master_leases" ADD "billingFromDate" date`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "master_leases" DROP COLUMN "billingFromDate"`,
    );
    await runner.query(`ALTER TABLE "import_batches" DROP COLUMN "kind"`);
    await runner.query(`DROP TYPE "public"."import_batches_kind_enum"`);
  }
}
