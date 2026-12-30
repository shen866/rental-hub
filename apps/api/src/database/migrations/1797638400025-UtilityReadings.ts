import type { MigrationInterface, QueryRunner } from 'typeorm';
export class UtilityReadings1797638400025 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query(`ALTER TABLE meters ADD "initialDate" date;
 ALTER TABLE meter_readings ADD "utilitySnapshot" jsonb;
 ALTER TABLE expenses ADD "utilityContractId" uuid REFERENCES master_leases(id), ADD "utilityMonth" varchar(7);
 CREATE INDEX utility_history ON meter_readings ("masterLeaseId",month DESC) WHERE "utilitySnapshot" IS NOT NULL;
 CREATE UNIQUE INDEX uq_utility_expense ON expenses ("utilityContractId","utilityMonth") WHERE "deletedAt" IS NULL AND status <> 'VOID'`);
  }
  async down(q: QueryRunner) {
    await q.query(
      'ALTER TABLE expenses DROP "utilityContractId", DROP "utilityMonth"; ALTER TABLE meter_readings DROP "utilitySnapshot"; ALTER TABLE meters DROP "initialDate"',
    );
  }
}
