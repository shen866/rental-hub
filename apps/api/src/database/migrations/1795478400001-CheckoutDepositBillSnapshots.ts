import { MigrationInterface, QueryRunner } from 'typeorm';

export class CheckoutDepositBillSnapshots1795478400001 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `ALTER TABLE "checkouts" ADD COLUMN "depositBillSnapshots" jsonb NOT NULL DEFAULT '[]'`,
    );
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      'ALTER TABLE "checkouts" DROP COLUMN "depositBillSnapshots"',
    );
  }
}
