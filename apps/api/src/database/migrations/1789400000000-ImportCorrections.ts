import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 错误行在线修正覆盖层：文件仍是事实源，
 * 在线修正以 batchId + sheetName + rowNumber + field 行级唯一地记录覆盖值。
 */
export class ImportCorrections1789400000000 implements MigrationInterface {
  name = 'ImportCorrections1789400000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "import_corrections" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "batchId" uuid NOT NULL,
        "sheetName" varchar NOT NULL,
        "rowNumber" int NOT NULL,
        "field" varchar NOT NULL,
        "value" jsonb NOT NULL,
        "operatorId" uuid NOT NULL,
        "reason" varchar,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "FK_import_corrections_batch" FOREIGN KEY ("batchId") REFERENCES "import_batches"("id") ON DELETE CASCADE,
        CONSTRAINT "UQ_import_corrections_cell" UNIQUE ("batchId", "sheetName", "rowNumber", "field")
      )`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_import_corrections_batch" ON "import_corrections" ("batchId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "import_corrections"`);
  }
}
