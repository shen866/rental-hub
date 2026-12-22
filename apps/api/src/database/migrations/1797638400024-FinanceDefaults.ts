import type { MigrationInterface, QueryRunner } from 'typeorm';
export class FinanceDefaults1797638400024 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(
      `ALTER TABLE fee_types ADD "defaultPrice" numeric(12,2), ADD unit varchar(12) NOT NULL DEFAULT '次', ADD cycle varchar(10) NOT NULL DEFAULT 'ONCE', ADD enabled boolean NOT NULL DEFAULT true`,
    );
    await q.query(
      `ALTER TABLE maintenance_work_orders ADD assignments jsonb NOT NULL DEFAULT '[]'`,
    );
    await q.query(
      'ALTER TABLE expenses ADD "voucherName" varchar(255), ADD "voucherData" bytea',
    );
  }
  async down(q: QueryRunner) {
    await q.query('ALTER TABLE maintenance_work_orders DROP assignments');
    await q.query(
      'ALTER TABLE expenses DROP "voucherData", DROP "voucherName"',
    );
    await q.query(
      'ALTER TABLE fee_types DROP "defaultPrice", DROP unit, DROP cycle, DROP enabled',
    );
  }
}
