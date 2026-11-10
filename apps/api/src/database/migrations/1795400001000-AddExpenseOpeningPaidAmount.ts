import { MigrationInterface, QueryRunner } from 'typeorm';

/** 期初应付的历史已付与迁移后的付款流水分账保存，重算时不得互相覆盖。 */
export class AddExpenseOpeningPaidAmount1795400001000 implements MigrationInterface {
  /** expand 新列，并从当前已付快照扣除后续净付款以还原期初已付。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "expenses" ADD "openingPaidAmount" numeric(12,2) NOT NULL DEFAULT 0`,
    );
    // 当前 paidAmount 是期初快照与后续净付款的合计；扣除现有流水即可还原期初快照。
    await queryRunner.query(
      `UPDATE "expenses" AS e
       SET "openingPaidAmount" = e."paidAmount" - COALESCE((
         SELECT SUM(d."amount")
         FROM "disbursements" AS d
         WHERE d."expenseId" = e."id"
       ), 0)
       WHERE e."source" = 'CONTRACT'
         AND e."note" = '历史未结应付，已核销金额非当日现金流水'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "expenses" DROP COLUMN "openingPaidAmount"`,
    );
  }
}
