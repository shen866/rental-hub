import { MigrationInterface, QueryRunner } from 'typeorm';

/** 导入批次类型列从未被写入或读取，批次身份由 options.mode 与来源记录承担。 */
export class DropImportBatchType1789560000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "import_batches" DROP COLUMN "type"`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "import_batches" ADD "type" varchar NOT NULL DEFAULT 'history'`,
    );
  }
}
