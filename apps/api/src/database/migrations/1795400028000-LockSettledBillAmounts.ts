import { MigrationInterface, QueryRunner } from 'typeorm';

/** 保留原账单，追加差额单用途和首次结清锁定事实。 */
export class LockSettledBillAmounts1795400028000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE bills
      ADD COLUMN "adjustmentType" varchar,
      ADD COLUMN "amountLockedAt" timestamptz`);
    await runner.query(
      `UPDATE bills SET "amountLockedAt" = "updatedAt" WHERE status = 'PAID'`,
    );
    await runner.query(
      `CREATE INDEX idx_bills_adjusts_bill ON bills ("adjustsBillId")`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX idx_bills_adjusts_bill');
    await runner.query(
      'ALTER TABLE bills DROP COLUMN "amountLockedAt", DROP COLUMN "adjustmentType"',
    );
  }
}
