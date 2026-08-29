import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameWaiverAmountToDiscountAmount1787923316929
  implements MigrationInterface
{
  name = 'RenameWaiverAmountToDiscountAmount1787923316929';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" RENAME COLUMN "waiverAmount" TO "discountAmount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "discountAmount" TYPE numeric(12,2)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "discountAmount" TYPE numeric(10,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" RENAME COLUMN "discountAmount" TO "waiverAmount"`,
    );
  }
}
