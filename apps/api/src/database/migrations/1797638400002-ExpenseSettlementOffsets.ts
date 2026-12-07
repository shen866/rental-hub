import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExpenseSettlementOffsets1797638400002 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE expenses ADD COLUMN "settlementOffsetAmount" numeric(12,2) NOT NULL DEFAULT 0',
    );
  }
  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE expenses DROP COLUMN "settlementOffsetAmount"',
    );
  }
}
