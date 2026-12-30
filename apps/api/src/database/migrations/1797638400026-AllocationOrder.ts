import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AllocationOrder1797638400026 implements MigrationInterface {
  async up(runner: QueryRunner) {
    // 分两步加默认值，避免为历史行生成虚假的核销顺序。
    await runner.query(`
      ALTER TABLE payment_allocations ADD "allocationOrder" bigint;
      CREATE SEQUENCE payment_allocation_order OWNED BY payment_allocations."allocationOrder";
      ALTER TABLE payment_allocations ALTER COLUMN "allocationOrder"
        SET DEFAULT nextval('payment_allocation_order')
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE payment_allocations DROP COLUMN "allocationOrder"',
    );
  }
}
