import { MigrationInterface, QueryRunner } from 'typeorm';
/** 由账务维护作废结算所需的押金快照。 */
export class CheckoutDepositSnapshots1797465600002 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      `CREATE TABLE checkout_deposit_snapshots (
        "checkoutId" uuid PRIMARY KEY REFERENCES checkouts(id) ON DELETE CASCADE,
        snapshots jsonb NOT NULL CHECK (jsonb_typeof(snapshots) = 'array')
      );
      ALTER TABLE checkouts DROP COLUMN "depositBillSnapshots"`,
    );
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query(
      `ALTER TABLE checkouts ADD COLUMN "depositBillSnapshots" jsonb NOT NULL DEFAULT '[]'; DROP TABLE checkout_deposit_snapshots`,
    );
  }
}
