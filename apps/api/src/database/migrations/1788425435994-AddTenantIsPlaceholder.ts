import { MigrationInterface, QueryRunner } from 'typeorm';

/** 租客表新增占位标记（导入时未提供租客信息自动生成） */
export class AddTenantIsPlaceholder1788425435994 implements MigrationInterface {
  name = 'AddTenantIsPlaceholder1788425435994';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tenants" ADD "isPlaceholder" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tenants" DROP COLUMN "isPlaceholder"`,
    );
  }
}
