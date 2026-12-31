import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ApartmentDirectoryAddress1797638400036 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE OR REPLACE VIEW apartment_directory WITH (security_barrier=true) AS
      SELECT id,name,address,"deletedAt",COALESCE(NULLIF("addressDetail",''),address) AS "addressDetail"
      FROM apartments WHERE "deletedAt" IS NULL`);
  }

  async down(runner: QueryRunner) {
    // 保留依赖视图和已有授权，同时解除对基础表新增列的依赖。
    await runner.query(`CREATE OR REPLACE VIEW apartment_directory WITH (security_barrier=true) AS
      SELECT id,name,address,"deletedAt",address AS "addressDetail" FROM apartments WHERE "deletedAt" IS NULL`);
  }
}
