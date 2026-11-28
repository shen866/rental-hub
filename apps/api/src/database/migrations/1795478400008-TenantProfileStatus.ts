import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TenantProfileStatus1795478400008 implements MigrationInterface {
  /** 保留租客主键和关联，只清理可由导入合同编号确认的旧默认姓名。 */
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      ALTER TABLE tenants ADD COLUMN "profileStatus" varchar NOT NULL DEFAULT 'COMPLETE'
        CHECK ("profileStatus" IN ('PENDING', 'COMPLETE'))
    `);
    await queryRunner.query(`
      UPDATE tenants SET "profileStatus" = 'PENDING' WHERE "isPlaceholder"
    `);
    await queryRunner.query(`
      UPDATE tenants t SET name = ''
      FROM leases l
      WHERE t."isPlaceholder" AND l."tenantId" = t.id
        AND t.name = '待补录-' || (l."importHandover"->>'leaseRef')
    `);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      UPDATE tenants SET "isPlaceholder" = ("profileStatus" = 'PENDING')
    `);
    await queryRunner.query('ALTER TABLE tenants DROP COLUMN "profileStatus"');
  }
}
