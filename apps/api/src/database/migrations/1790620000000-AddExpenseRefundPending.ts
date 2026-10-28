import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExpenseRefundPending1790620000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TYPE "expenses_status_enum" ADD VALUE IF NOT EXISTS 'REFUND_PENDING'`,
    );
  }

  down(): never {
    throw new Error('不能安全回退 REFUND_PENDING 状态，请先人工处理待追回应付');
  }
}
