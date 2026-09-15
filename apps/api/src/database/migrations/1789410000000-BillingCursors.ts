import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 出账游标：leases / master_leases 增加 nextBillingDate（可空，懒收养）。
 * 新列无默认值、无回填——首次 billUpTo / billExpensesUpTo 时对生效租约/合同按需初始化。
 */
export class BillingCursors1789410000000 implements MigrationInterface {
  name = 'BillingCursors1789410000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "leases" ADD COLUMN "nextBillingDate" date`,
    );
    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD COLUMN "nextBillingDate" date`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "master_leases" DROP COLUMN "nextBillingDate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" DROP COLUMN "nextBillingDate"`,
    );
  }
}
