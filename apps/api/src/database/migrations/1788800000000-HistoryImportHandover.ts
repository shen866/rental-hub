import { MigrationInterface, QueryRunner } from 'typeorm';
export class HistoryImportHandover1788800000000 implements MigrationInterface {
  /** 历史事实与日常流水分离，来源唯一约束覆盖跨批次重试。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."bills_status_enum" ADD VALUE IF NOT EXISTS 'UNVERIFIED'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."bills_source_enum" ADD VALUE IF NOT EXISTS 'HISTORY'`,
    );
    await queryRunner.query(
      `ALTER TABLE leases ADD COLUMN "importHandover" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE bills ADD COLUMN "openingPaidAmount" numeric(12,2) NOT NULL DEFAULT 0, ADD COLUMN "openingReductionAmount" numeric(12,2) NOT NULL DEFAULT 0, ADD COLUMN "importBatchId" varchar, ADD COLUMN "historicalRef" varchar, ALTER COLUMN "dueDate" DROP NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE import_batches ADD COLUMN options jsonb, ADD COLUMN "contextHash" varchar, ADD COLUMN warnings jsonb`,
    );
    await queryRunner.query(
      `CREATE TABLE import_records (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "sourceName" varchar NOT NULL, "apartmentId" varchar NOT NULL, kind varchar NOT NULL, "externalRef" varchar NOT NULL, "entityId" varchar NOT NULL, fingerprint varchar NOT NULL, "batchId" varchar NOT NULL)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_import_record_source" ON import_records ("sourceName", "apartmentId", kind, "externalRef")`,
    );
  }
  /** 无正式数据时仍保留可回退的结构；新增枚举值留存以避免破坏其他事务。 */
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE import_records`);
    await queryRunner.query(
      `ALTER TABLE import_batches DROP COLUMN options, DROP COLUMN "contextHash", DROP COLUMN warnings`,
    );
    await queryRunner.query(
      `ALTER TABLE bills DROP COLUMN "openingPaidAmount", DROP COLUMN "openingReductionAmount", DROP COLUMN "importBatchId", DROP COLUMN "historicalRef"`,
    );
    await queryRunner.query(`ALTER TABLE leases DROP COLUMN "importHandover"`);
  }
}
