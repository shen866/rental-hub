import { MigrationInterface, QueryRunner } from 'typeorm';

/** 计费周期起点与按交租月份汇总的账期分开命名，保留全部账单数据。 */
export class RenameBillBillingCycle1795400027000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE bills RENAME COLUMN "billingPeriodStart" TO "billingCycleStart"',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE bills RENAME COLUMN "billingCycleStart" TO "billingPeriodStart"',
    );
  }
}
