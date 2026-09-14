import { MigrationInterface, QueryRunner } from 'typeorm';

export class BillingAttempts1789320000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "billing_attempts" ("id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "side" varchar NOT NULL, "targetId" uuid NOT NULL, "throughDate" date NOT NULL, "generatedIds" text[] NOT NULL DEFAULT '{}', "error" varchar, "resolvedAt" timestamptz, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
    await runner.query(
      `CREATE INDEX "IDX_billing_attempt_pending" ON "billing_attempts" ("side", "resolvedAt")`,
    );
  }
  down(): Promise<void> {
    return Promise.reject(new Error('出账执行记录需保留，请使用向前修复'));
  }
}
