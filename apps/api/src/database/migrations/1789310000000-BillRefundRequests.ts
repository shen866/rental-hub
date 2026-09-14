import { MigrationInterface, QueryRunner } from 'typeorm';

export class BillRefundRequests1789310000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `CREATE TABLE "bill_refunds" ("id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "billId" uuid NOT NULL, "auditId" uuid, "remainingAmount" numeric(12,2) NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_bill_refunds_bill" ON "bill_refunds" ("billId")`,
    );
    await runner.query(
      `ALTER TABLE "payments" ADD "requestId" uuid, ADD "refundId" uuid`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_payment_request" ON "payments" ("billId", "requestId")`,
    );
  }
  down(): Promise<void> {
    return Promise.reject(new Error('退款事实只保留，请使用向前修复迁移'));
  }
}
