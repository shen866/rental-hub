import type { MigrationInterface, QueryRunner } from 'typeorm';

export class MergedCheckoutBills1797638400019 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      `ALTER TABLE settlements ADD COLUMN "mergedBills" jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof("mergedBills")='array')`,
    );
  }

  async down(runner: QueryRunner) {
    const [row] = (await runner.query(
      `SELECT EXISTS(SELECT FROM settlements WHERE "mergedBills" <> '[]'::jsonb) AS used`,
    )) as { used: boolean }[];
    if (row.used) throw new Error('存在合并结算凭据，不能删除原账单快照');
    await runner.query('ALTER TABLE settlements DROP COLUMN "mergedBills"');
  }
}
