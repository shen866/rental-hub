import { MigrationInterface, QueryRunner } from 'typeorm';

export class SetCombinedApartmentPricingModeDefault1795400005000 implements MigrationInterface {
  name = 'SetCombinedApartmentPricingModeDefault1795400005000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "pricingMode" SET DEFAULT 'UTILITY_MARGIN_AND_MANAGEMENT_FEE'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "pricingMode" SET DEFAULT 'MANAGEMENT_FEE'`,
    );
  }
}
