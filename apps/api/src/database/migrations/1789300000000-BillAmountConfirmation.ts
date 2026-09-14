import { MigrationInterface, QueryRunner } from 'typeorm';

/** 扩展确认状态与审计；存量待抄表水电保守置未确认，不猜测历史用量。 */
export class BillAmountConfirmation1789300000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TYPE "public"."bills_status_enum" ADD VALUE IF NOT EXISTS 'REFUND_PENDING'`,
    );
    await runner.query(
      `CREATE TYPE "public"."bill_items_confirmation_enum" AS ENUM ('CONFIRMED', 'MISSING_READING', 'INVALID_READING')`,
    );
    await runner.query(
      `ALTER TABLE "bill_items" ADD "confirmation" "public"."bill_items_confirmation_enum" NOT NULL DEFAULT 'CONFIRMED', ADD "confirmationReason" varchar`,
    );
    await runner.query(
      `UPDATE "bill_items" i SET "confirmation" = 'MISSING_READING', "confirmationReason" = '历史待抄表项目，请核实读数' FROM "bills" b WHERE i."billId" = b.id AND b.status = 'PENDING' AND i.category = 'UTILITY'`,
    );
    await runner.query(
      `ALTER TABLE "bills" ADD "confirmedAmount" numeric(12,2) NOT NULL DEFAULT 0, ADD "revision" integer NOT NULL DEFAULT 0`,
    );
    await runner.query(
      `UPDATE "bills" b SET "confirmedAmount" = COALESCE((SELECT SUM(i.amount) FROM "bill_items" i WHERE i."billId" = b.id AND i."deletedAt" IS NULL AND i.confirmation = 'CONFIRMED'), 0)`,
    );
    await runner.query(
      `ALTER TABLE "deposit_transactions" ADD "paymentId" uuid`,
    );
    await runner.query(
      `CREATE TABLE "bill_audits" ("id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(), "billId" uuid NOT NULL, "action" varchar NOT NULL, "operatorId" uuid, "reason" varchar NOT NULL, "before" jsonb NOT NULL, "after" jsonb NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`,
    );
    await runner.query(
      `CREATE INDEX "IDX_bill_audits_bill_created" ON "bill_audits" ("billId", "createdAt")`,
    );
  }

  /** 审计事实不在回滚时删除；仅空表可回退结构。 */
  async down(runner: QueryRunner): Promise<void> {
    const rows = (await runner.query(
      `SELECT EXISTS(SELECT 1 FROM "bill_audits") AS present`,
    )) as Array<{ present: boolean }>;
    if (rows[0].present)
      throw new Error('已有账单审计事实，不能删除；请使用向前修复迁移');
    await runner.query(`DROP TABLE "bill_audits"`);
    await runner.query(
      `ALTER TABLE "deposit_transactions" DROP COLUMN "paymentId"`,
    );
    await runner.query(
      `ALTER TABLE "bills" DROP COLUMN "confirmedAmount", DROP COLUMN "revision"`,
    );
    await runner.query(
      `ALTER TABLE "bill_items" DROP COLUMN "confirmation", DROP COLUMN "confirmationReason"`,
    );
    await runner.query(`DROP TYPE "public"."bill_items_confirmation_enum"`);
  }
}
