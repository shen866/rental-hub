import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddManualExpenseType1795400017000 implements MigrationInterface {
  name = 'AddManualExpenseType1795400017000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD "expenseType" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "CHK_expense_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "CHK_expense_source" CHECK ((source = 'CONTRACT' AND "masterLeaseId" IS NOT NULL) OR (source = 'MANUAL' AND "apartmentId" IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL) OR (source = 'DEPOSIT' AND "masterLeaseId" IS NOT NULL))`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP CONSTRAINT "CHK_expense_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD CONSTRAINT "CHK_expense_source" CHECK ((source = 'CONTRACT' AND "masterLeaseId" IS NOT NULL) OR (source = 'MANUAL' AND "apartmentId" IS NOT NULL AND payee IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL) OR (source = 'DEPOSIT' AND "masterLeaseId" IS NOT NULL))`,
    );
    await queryRunner.query(`ALTER TABLE "expenses" DROP COLUMN "expenseType"`);
  }
}
