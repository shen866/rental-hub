import { MigrationInterface, QueryRunner } from 'typeorm';

/** 批量期初核实的逐项结果需回指具体账单；历史批量（按租约）记录保持 billId 为空。 */
export class BulkResultBillId1789390000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "import_bulk_results" ADD COLUMN "billId" uuid`,
    );
  }
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "import_bulk_results" DROP COLUMN "billId"`,
    );
  }
}
