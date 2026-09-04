import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 租约到期自动续租（F-21）。
 *
 * 业务口径：租约到达结束日时，双方均未提出退租则自动续租，续租后为「不定期」
 * （无固定结束日），持续占用房间并按周期出账；不定期期间提出退租不构成违约。
 *
 * - `endDate` 改为可空：null = 自动续租中的不定期租约；
 * - `originalEndDate`：转入不定期前的原结束日（留痕，重设结束日时清空）；
 * - `autoRenew`：到期是否自动续租，默认开启（存量租约一并开启，按统一规则由定时任务处理）；
 * - `autoRenewedAt`：转入不定期的时点。
 */
export class AddLeaseAutoRenew1788506881000 implements MigrationInterface {
  name = 'AddLeaseAutoRenew1788506881000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "endDate" DROP NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "leases" ADD "originalEndDate" date`);
    await queryRunner.query(
      `ALTER TABLE "leases" ADD "autoRenew" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ADD "autoRenewedAt" TIMESTAMP WITH TIME ZONE`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 回退顺序：先把不定期租约的结束日还原（原结束日 → 起租日兜底），再收列与约束
    await queryRunner.query(
      `UPDATE "leases" SET "endDate" = COALESCE("endDate", "originalEndDate", "startDate")`,
    );
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "autoRenewedAt"`);
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "autoRenew"`);
    await queryRunner.query(
      `ALTER TABLE "leases" DROP COLUMN "originalEndDate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "endDate" SET NOT NULL`,
    );
  }
}
