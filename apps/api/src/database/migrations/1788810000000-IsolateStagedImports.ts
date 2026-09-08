import { MigrationInterface, QueryRunner } from 'typeorm';

/** 为导入新建的房间和租客增加经营域发布边界，并回填已有导入记录。 */
export class IsolateStagedImports1788810000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE rooms ADD COLUMN "importBatchId" varchar, ADD COLUMN "managedAt" timestamptz`,
    );
    await queryRunner.query(
      `ALTER TABLE tenants ADD COLUMN "importBatchId" varchar, ADD COLUMN "managedAt" timestamptz`,
    );
    await queryRunner.query(
      `UPDATE leases SET "importHandover" = "importHandover" || jsonb_build_object('managementStatus', 'STAGED', 'managedAt', NULL, 'waterBillingMode', NULL, 'powerBillingMode', NULL) WHERE "importHandover" IS NOT NULL AND NOT ("importHandover" ? 'managementStatus')`,
    );
    await queryRunner.query(
      `UPDATE tenants t SET "importBatchId" = r."batchId" FROM import_records r WHERE r.kind = 'tenant' AND r."entityId" = t.id::text AND t."importBatchId" IS NULL`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE leases SET "importHandover" = ("importHandover" - 'managementStatus' - 'managedAt' - 'waterBillingMode' - 'powerBillingMode') WHERE "importHandover" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE tenants DROP COLUMN "managedAt", DROP COLUMN "importBatchId"`,
    );
    await queryRunner.query(
      `ALTER TABLE rooms DROP COLUMN "managedAt", DROP COLUMN "importBatchId"`,
    );
  }
}
