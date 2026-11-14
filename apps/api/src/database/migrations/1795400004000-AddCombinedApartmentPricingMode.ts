import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCombinedApartmentPricingMode1795400004000 implements MigrationInterface {
  name = 'AddCombinedApartmentPricingMode1795400004000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."apartments_pricingmode_enum" ADD VALUE IF NOT EXISTS 'UTILITY_MARGIN_AND_MANAGEMENT_FEE'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "pricingMode" DROP DEFAULT`,
    );
    await queryRunner.query(
      `UPDATE "apartments" SET "pricingMode" = 'MANAGEMENT_FEE' WHERE "pricingMode" = 'UTILITY_MARGIN_AND_MANAGEMENT_FEE'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."apartments_pricingmode_enum" RENAME TO "apartments_pricingmode_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."apartments_pricingmode_enum" AS ENUM('UTILITY_MARGIN', 'MANAGEMENT_FEE')`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "pricingMode" TYPE "public"."apartments_pricingmode_enum" USING "pricingMode"::text::"public"."apartments_pricingmode_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."apartments_pricingmode_enum_old"`,
    );
    await queryRunner.query(
      `ALTER TABLE "apartments" ALTER COLUMN "pricingMode" SET DEFAULT 'MANAGEMENT_FEE'`,
    );
  }
}
