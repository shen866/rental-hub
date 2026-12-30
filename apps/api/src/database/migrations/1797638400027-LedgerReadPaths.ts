import type { MigrationInterface, QueryRunner } from 'typeorm';

export class LedgerReadPaths1797638400027 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE INDEX ledger_deposits ON expenses ("scopeId",id) WHERE source='DEPOSIT';
      CREATE INDEX ledger_base_rents ON expenses ("scopeId","periodStart")
        WHERE source='CONTRACT' AND "adjustsExpenseId" IS NULL AND "deletedAt" IS NULL AND status<>'VOID';
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP INDEX ledger_base_rents, ledger_deposits');
  }
}
