import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCheckoutTerminationLiability1788650000000 implements MigrationInterface {
  name = 'AddCheckoutTerminationLiability1788650000000';

  /** 保存新结算责任及金额，历史记录不推断违约责任。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "settlements"
      ADD "terminationReason" character varying,
      ADD "isEarly" boolean,
      ADD "tenantPenaltyAmount" numeric(12,2) NOT NULL DEFAULT 0,
      ADD "landlordCompensationAmount" numeric(12,2) NOT NULL DEFAULT 0`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "settlements"
      DROP COLUMN "landlordCompensationAmount",
      DROP COLUMN "tenantPenaltyAmount",
      DROP COLUMN "isEarly",
      DROP COLUMN "terminationReason"`);
  }
}
