import { MigrationInterface, QueryRunner } from 'typeorm';
/** 由账务维护作废结算所需的押金快照，历史验收单沿用同一份数据。 */
export class CheckoutDepositSnapshots1797465600002 implements MigrationInterface {
  async up(queryRunner: QueryRunner) {
    await queryRunner.query(
      'CREATE VIEW checkout_deposit_snapshots AS SELECT id,"depositBillSnapshots" AS snapshots FROM checkouts',
    );
  }
  async down(queryRunner: QueryRunner) {
    await queryRunner.query('DROP VIEW checkout_deposit_snapshots');
  }
}
