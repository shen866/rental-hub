import { MigrationInterface, QueryRunner } from 'typeorm';

export class OperatingQueryIndexes1797638400007 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE INDEX idx_payments_paid_at_id ON payments ("paidAt", id)',
    );
    await runner.query(`CREATE INDEX idx_bills_open_status ON bills (status,"leaseId")
      WHERE status IN ('PENDING','PARTIAL','UNPAID') AND "deletedAt" IS NULL`);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP INDEX idx_bills_open_status');
    await runner.query('DROP INDEX idx_payments_paid_at_id');
  }
}
