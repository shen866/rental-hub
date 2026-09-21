import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 付房东押金应付账单：
 * 1) expense_items.category 增加 DEPOSIT（押金应付账单条目）；
 * 2) expenses.source 约束放行 DEPOSIT（独立押金账单，masterLeaseId 必填）；
 * 3) landlord_deposit_transactions 增加 disbursementId——
 *    押金应付付款（Disbursement）回写台账的 PAY 流水按该字段识别，与结转/迁入的非现金流水区分。
 */
export class AddLandlordDepositExpense1790000000000 implements MigrationInterface {
  name = 'AddLandlordDepositExpense1790000000000';

  public async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TYPE "public"."expense_items_category_enum" ADD VALUE IF NOT EXISTS 'DEPOSIT'`,
    );
    await runner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "CHK_expense_source"`,
    );
    await runner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "CHK_expense_source" CHECK ((source = 'CONTRACT' AND "masterLeaseId" IS NOT NULL) OR (source = 'MANUAL' AND "apartmentId" IS NOT NULL AND payee IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL) OR (source = 'DEPOSIT' AND "masterLeaseId" IS NOT NULL))`,
    );
    await runner.query(
      `ALTER TABLE "landlord_deposit_transactions" ADD "disbursementId" uuid`,
    );
  }

  public async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "landlord_deposit_transactions" DROP COLUMN "disbursementId"`,
    );
    await runner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "CHK_expense_source"`,
    );
    await runner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "CHK_expense_source" CHECK ((source = 'CONTRACT' AND "masterLeaseId" IS NOT NULL) OR (source = 'MANUAL' AND "apartmentId" IS NOT NULL AND payee IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL))`,
    );
    // PostgreSQL 不支持从枚举删除值：DEPOSIT 保留（向前修复）。
  }
}
