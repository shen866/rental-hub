import { MigrationInterface, QueryRunner } from 'typeorm';

/** 导入批次审计表 */
export class CreateImportBatches1788166065415 implements MigrationInterface {
  name = 'CreateImportBatches1788166065415';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "import_batch_status_enum" AS ENUM ('PENDING', 'COMPLETED', 'FAILED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "import_batches" (
        "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
        "type" varchar NOT NULL DEFAULT 'history',
        "status" "import_batch_status_enum" NOT NULL DEFAULT 'PENDING',
        "filePath" varchar,
        "totalRows" int NOT NULL DEFAULT 0,
        "successRows" int NOT NULL DEFAULT 0,
        "failedRows" int NOT NULL DEFAULT 0,
        "stats" jsonb,
        "errors" jsonb,
        "operatorId" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now()
      )`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "import_batches"`);
    await queryRunner.query(`DROP TYPE "import_batch_status_enum"`);
  }
}
