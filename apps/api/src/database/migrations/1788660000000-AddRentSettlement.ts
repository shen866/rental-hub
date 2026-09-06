import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRentSettlement1788660000000 implements MigrationInterface {
  name = 'AddRentSettlement1788660000000';

  /** 保存结算计价依据、轧差净额和原账单调整关联，历史结算保持原状。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "settlements"
      ADD "rentSettlementMode" varchar,
      ADD "dailyRent" numeric(12,2),
      ADD "dailyRentStartDate" date,
      ADD "dailyRentDays" integer NOT NULL DEFAULT 0,
      ADD "rentAdjustmentAmount" numeric(12,2) NOT NULL DEFAULT 0,
      ADD "settlementNetAmount" numeric(12,2) NOT NULL DEFAULT 0`);
    await queryRunner.query(`ALTER TABLE "bill_items"
      ADD "adjustmentCheckoutId" uuid,
      ADD "adjustsItemId" uuid`);
    await queryRunner.query(`CREATE UNIQUE INDEX "UQ_checkout_rent_adjustment"
      ON "bill_items" ("adjustmentCheckoutId", "adjustsItemId")
      WHERE "adjustmentCheckoutId" IS NOT NULL AND "deletedAt" IS NULL`);
  }

  /** 仅移除本迁移新增的结算字段及索引。 */
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "UQ_checkout_rent_adjustment"');
    await queryRunner.query(
      'ALTER TABLE "bill_items" DROP "adjustmentCheckoutId", DROP "adjustsItemId"',
    );
    await queryRunner.query(`ALTER TABLE "settlements"
      DROP "rentSettlementMode", DROP "dailyRent", DROP "dailyRentStartDate",
      DROP "dailyRentDays", DROP "rentAdjustmentAmount", DROP "settlementNetAmount"`);
  }
}
