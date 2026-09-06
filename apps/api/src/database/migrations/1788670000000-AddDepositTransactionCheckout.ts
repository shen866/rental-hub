import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDepositTransactionCheckout1788670000000 implements MigrationInterface {
  name = 'AddDepositTransactionCheckout1788670000000';

  /** 押金退租流水关联验收单，作废重算时按验收单负冲。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" ADD "checkoutId" uuid`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "deposit_transactions" DROP COLUMN "checkoutId"`,
    );
  }
}
