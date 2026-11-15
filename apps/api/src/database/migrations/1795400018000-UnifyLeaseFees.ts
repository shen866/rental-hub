import { MigrationInterface, QueryRunner } from 'typeorm';

/** 管理费回归普通附加费；保留旧列为零，兼容发布切换期间的旧版本。 */
export class UnifyLeaseFees1795400018000 implements MigrationInterface {
  name = 'UnifyLeaseFees1795400018000';

  /** 合并同名费用并保留原金额总和，已出账金额与收付款记录不变。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      WITH targets AS (
        SELECT DISTINCT ON (f."leaseId") f.id, l."managementFee" AS amount
        FROM lease_fees f JOIN leases l ON l.id = f."leaseId"
        WHERE f."deletedAt" IS NULL AND f.name = '管理费' AND l."managementFee" > 0
        ORDER BY f."leaseId", f."createdAt", f.id
      )
      UPDATE lease_fees f SET amount = f.amount + targets.amount
      FROM targets WHERE f.id = targets.id
    `);
    await queryRunner.query(`
      INSERT INTO lease_fees ("leaseId", name, amount, type)
      SELECT l.id, '管理费', l."managementFee", 'MANAGEMENT'
      FROM leases l
      WHERE l."managementFee" > 0 AND NOT EXISTS (
        SELECT 1 FROM lease_fees f WHERE f."leaseId" = l.id AND f."deletedAt" IS NULL AND f.name = '管理费'
      )
    `);
    await queryRunner.query(
      `UPDATE leases SET "managementFee" = 0 WHERE "managementFee" <> 0`,
    );
    await queryRunner.query(`
      UPDATE bill_items i SET category = 'FEE'
      FROM bills b
      WHERE b.id = i."billId" AND b.source IN ('PERIODIC', 'HISTORY') AND i.category = 'OTHER'
        AND EXISTS (SELECT 1 FROM lease_fees f WHERE f."leaseId" = b."leaseId" AND f.name = i.name)
    `);
  }

  /** 费用来源合并后无法无损拆回；回滚应用仍可通过 fees 正常读取及计费。 */
  async down(): Promise<void> {}
}
