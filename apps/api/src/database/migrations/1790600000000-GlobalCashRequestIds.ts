import { MigrationInterface, QueryRunner } from 'typeorm';

export class GlobalCashRequestIds1790600000000 implements MigrationInterface {
  /** 请求意图全局唯一，现金流水按同一请求键组成可重放分组。 */
  async up(runner: QueryRunner): Promise<void> {
    const conflicts = (await runner.query(
      `SELECT "requestId" FROM "payments" WHERE "requestId" IS NOT NULL GROUP BY "requestId" HAVING COUNT(DISTINCT "billId") > 1 LIMIT 1`,
    )) as Array<{ requestId: string }>;
    if (conflicts.length > 0) {
      throw new Error('历史退款 requestId 跨账单冲突，请先人工核对现金流水');
    }
    await runner.query(
      `CREATE TABLE "cash_request_ids" ("requestId" uuid PRIMARY KEY, "kind" varchar NOT NULL, "targetId" varchar NOT NULL, "paidAt" timestamptz, "createdAt" timestamptz NOT NULL DEFAULT now())`,
    );
    await runner.query(
      `INSERT INTO "cash_request_ids" ("requestId", "kind", "targetId") SELECT DISTINCT ON ("requestId") "requestId", 'refund', "billId"::text FROM "payments" WHERE "requestId" IS NOT NULL`,
    );
    await runner.query(`DROP INDEX IF EXISTS "UQ_payment_request"`);
    await runner.query(
      `CREATE INDEX "IDX_payment_request" ON "payments" ("requestId")`,
    );
    await runner.query(`ALTER TABLE "disbursements" ADD "requestId" uuid`);
    await runner.query(
      `CREATE INDEX "IDX_disbursement_request" ON "disbursements" ("requestId")`,
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`DROP INDEX IF EXISTS "IDX_disbursement_request"`);
    await runner.query(`ALTER TABLE "disbursements" DROP COLUMN "requestId"`);
    await runner.query(`DROP INDEX IF EXISTS "IDX_payment_request"`);
    await runner.query(`DROP TABLE "cash_request_ids"`);
    await runner.query(
      `CREATE UNIQUE INDEX "UQ_payment_request" ON "payments" ("billId", "requestId")`,
    );
  }
}
