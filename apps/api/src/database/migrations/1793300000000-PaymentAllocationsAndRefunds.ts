import { MigrationInterface, QueryRunner } from 'typeorm';

export class PaymentAllocationsAndRefunds1793300000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`ALTER TABLE "payments" ADD "leaseId" uuid`);
    await runner.query(
      `ALTER TABLE "payments" ADD "transactionId" varchar(128)`,
    );
    await runner.query(
      `ALTER TABLE "payments" ADD "unallocatedAmount" numeric(12,2) NOT NULL DEFAULT 0`,
    );
    await runner.query(
      `UPDATE "payments" SET "leaseId" = "bills"."leaseId" FROM "bills" WHERE "bills"."id" = "payments"."billId"`,
    );
    await runner.query(
      `ALTER TABLE "payments" ALTER COLUMN "billId" DROP NOT NULL`,
    );
    await runner.query(
      `ALTER TABLE "payments" ALTER COLUMN "leaseId" SET NOT NULL`,
    );
    await runner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_payments_lease" FOREIGN KEY ("leaseId") REFERENCES "leases"("id")`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "uq_payments_transaction" ON "payments" ("transactionId") WHERE "transactionId" IS NOT NULL`,
    );
    await runner.query(
      `CREATE INDEX "IDX_payment_lease_paid_at" ON "payments" ("leaseId", "paidAt")`,
    );

    await runner.query(
      `CREATE TYPE "payment_refunds_method_enum" AS ENUM ('CASH', 'WECHAT', 'ALIPAY', 'BANK_TRANSFER', 'OTHER', 'DEPOSIT_DEDUCT')`,
    );
    await runner.query(
      `CREATE TABLE "payment_refunds" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "paymentId" uuid NOT NULL, "requestId" uuid NOT NULL, "recordedById" uuid NOT NULL, "amount" numeric(12,2) NOT NULL, "method" "payment_refunds_method_enum" NOT NULL, "refundedAt" timestamptz NOT NULL, "note" varchar, "createdAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "PK_payment_refunds" PRIMARY KEY ("id"), CONSTRAINT "CK_payment_refunds_amount_positive" CHECK ("amount" > 0), CONSTRAINT "FK_payment_refunds_payment" FOREIGN KEY ("paymentId") REFERENCES "payments"("id"), CONSTRAINT "FK_payment_refunds_recorded_by" FOREIGN KEY ("recordedById") REFERENCES "users"("id"))`,
    );
    await runner.query(
      `CREATE INDEX "IDX_payment_refund_payment_date" ON "payment_refunds" ("paymentId", "refundedAt")`,
    );
    await runner.query(
      `CREATE UNIQUE INDEX "uq_payment_refunds_request" ON "payment_refunds" ("requestId")`,
    );

    await runner.query(
      `CREATE TABLE "payment_allocations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "paymentId" uuid NOT NULL, "billId" uuid NOT NULL, "refundId" uuid, "amount" numeric(12,2) NOT NULL, "discountAmount" numeric(12,2) NOT NULL DEFAULT 0, "createdAt" timestamptz NOT NULL DEFAULT now(), CONSTRAINT "PK_payment_allocations" PRIMARY KEY ("id"), CONSTRAINT "FK_payment_allocations_payment" FOREIGN KEY ("paymentId") REFERENCES "payments"("id"), CONSTRAINT "FK_payment_allocations_bill" FOREIGN KEY ("billId") REFERENCES "bills"("id"), CONSTRAINT "FK_payment_allocations_refund" FOREIGN KEY ("refundId") REFERENCES "payment_refunds"("id"))`,
    );
    await runner.query(
      `CREATE INDEX "IDX_payment_allocation_payment_date" ON "payment_allocations" ("paymentId", "createdAt")`,
    );
    await runner.query(
      `CREATE INDEX "IDX_payment_allocation_bill_date" ON "payment_allocations" ("billId", "createdAt")`,
    );
    await runner.query(
      `INSERT INTO "payment_allocations" ("paymentId", "billId", "amount", "discountAmount", "createdAt") SELECT "id", "billId", "amount", "discountAmount", "createdAt" FROM "payments"`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP TABLE "payment_allocations"`);
    await runner.query(`DROP TABLE "payment_refunds"`);
    await runner.query(`DROP TYPE "payment_refunds_method_enum"`);
    await runner.query(`DROP INDEX IF EXISTS "IDX_payment_lease_paid_at"`);
    await runner.query(`DROP INDEX IF EXISTS "uq_payments_transaction"`);
    await runner.query(
      `ALTER TABLE "payments" DROP COLUMN "unallocatedAmount"`,
    );
    await runner.query(`ALTER TABLE "payments" DROP COLUMN "transactionId"`);
    await runner.query(`ALTER TABLE "payments" DROP COLUMN "leaseId"`);
    await runner.query(
      `ALTER TABLE "payments" ALTER COLUMN "billId" SET NOT NULL`,
    );
  }
}
