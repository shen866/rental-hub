import { MigrationInterface, QueryRunner } from 'typeorm';

export class ManualExpenses1789360000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE expenses ALTER "masterLeaseId" DROP NOT NULL, ADD source varchar NOT NULL DEFAULT 'CONTRACT', ADD "apartmentId" uuid, ADD payee varchar, ADD "expenseCategory" varchar, ADD "occurredDate" date, ADD voucher varchar, ADD "recordedById" uuid, ADD revision integer NOT NULL DEFAULT 0`,
    );
    await runner.query(
      `UPDATE expenses e SET "apartmentId" = m."apartmentId" FROM master_leases m WHERE m.id = e."masterLeaseId"`,
    );
    await runner.query(
      `ALTER TABLE expenses ADD CONSTRAINT "FK_expense_apartment" FOREIGN KEY ("apartmentId") REFERENCES apartments(id), ADD CONSTRAINT "CHK_expense_source" CHECK ((source = 'CONTRACT' AND "masterLeaseId" IS NOT NULL) OR (source = 'MANUAL' AND "apartmentId" IS NOT NULL AND payee IS NOT NULL AND "expenseCategory" IS NOT NULL AND "occurredDate" IS NOT NULL))`,
    );
    await runner.query(
      `CREATE TABLE expense_audits (id uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "expenseId" uuid NOT NULL, "operatorId" uuid, action varchar NOT NULL, reason varchar NOT NULL, "before" jsonb NOT NULL, "after" jsonb NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
  }
  down(): Promise<void> {
    return Promise.reject(new Error('经营支出及审计必须保留，请使用向前修复'));
  }
}
