import { MigrationInterface, QueryRunner } from 'typeorm';

export class DefaultLandlordUtilityBilling1795400016000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "utilityBillingMode" SET DEFAULT 'LANDLORD_BILL'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN "utilityBillingMode" SET DEFAULT 'METERED'`,
    );
  }
}
