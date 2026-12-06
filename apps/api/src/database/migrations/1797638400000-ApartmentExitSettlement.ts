import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 历史退房保持原结算来源，新退出分别登记实收和实付。 */
export class ApartmentExitSettlement1797638400000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE master_leases ADD "exitIncome" numeric(12,2) CHECK ("exitIncome">=0), ADD "exitExpense" numeric(12,2) CHECK ("exitExpense">=0)',
    );
    await runner.query(`UPDATE master_lease_termination_tasks SET status='FAILED',error='已改为统一退出，请在公寓合同中办理' WHERE status IN ('PENDING','RUNNING');
      UPDATE master_leases SET "isTerminating"=false,"exitMethod"=NULL WHERE "terminatedAt" IS NULL AND ("isTerminating" OR "exitMethod" IS NOT NULL)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(
      'ALTER TABLE master_leases DROP "exitIncome", DROP "exitExpense"',
    );
  }
}
