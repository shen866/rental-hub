import { MigrationInterface, QueryRunner } from 'typeorm';

export class CheckoutSettlementCleanup1788670000000 implements MigrationInterface {
  name = 'CheckoutSettlementCleanup1788670000000';

  /**
   * 退租轧差结算模型清理（系统未上线，直接收敛列）：
   * - deposit_transactions.checkoutId：押金退租流水关联验收单，作废重算时负冲
   * - deposit_transactions.paymentId：退租押金抵扣已废弃，无任何写入方，删除
   * - checkouts.tailBillId → settlementBillId：尾期账单概念已并入结算账单，正名
   */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" ADD "checkoutId" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" DROP COLUMN "paymentId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "checkouts" RENAME COLUMN "tailBillId" TO "settlementBillId"`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "checkouts" RENAME COLUMN "settlementBillId" TO "tailBillId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" ADD "paymentId" character varying`,
    );
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" DROP COLUMN "checkoutId"`,
    );
  }
}
