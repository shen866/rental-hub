import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 统一账单口径（每租约每出账日一张周期账单）：
 * 1) deposits 增加 itemId——首期账单并入押金条目后，押金台账按条目定位与分摊；
 * 2) 存量未收（无任何现金流）的独立押金账单合并进同租约首期周期账单：
 *    条目随迁、台账改指、原押金账单删除、目标账单总额与状态重算；
 *    已发生收款/作废的押金账单是历史资金事实，保留原样；
 * 3) 全量回填押金台账的条目关联（按条目名称前缀区分钥匙/房间）。
 */
export class MergeDepositIntoFirstBill1789930000000 implements MigrationInterface {
  name = 'MergeDepositIntoFirstBill1789930000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "deposits" ADD COLUMN "itemId" varchar`,
    );

    // 待合并映射：未收独立押金账单 → 同租约最早的含租金条目的周期账单
    await queryRunner.query(`
      CREATE TEMP TABLE "deposit_bill_merge" AS
      SELECT b.id AS deposit_bill_id, b."leaseId" AS lease_id,
        (SELECT p.id FROM bills p
          WHERE p."leaseId" = b."leaseId"
            AND p.source = 'PERIODIC'
            AND p.status NOT IN ('VOID', 'WRITTEN_OFF')
            AND EXISTS (
              SELECT 1 FROM bill_items ri
              WHERE ri."billId" = p.id AND ri.category = 'RENT'
                AND ri."deletedAt" IS NULL
            )
          ORDER BY p."billingDate" ASC, p.id ASC
          LIMIT 1) AS target_id
      FROM bills b
      WHERE b.source = 'DEPOSIT'
        AND b.status IN ('UNPAID', 'PENDING')
        AND b."paidAmount" = 0
        AND b."openingPaidAmount" = 0
        AND NOT EXISTS (SELECT 1 FROM payments pm WHERE pm."billId" = b.id)
    `);

    // 押金条目随迁到首期周期账单
    await queryRunner.query(`
      UPDATE "bill_items" i
      SET "billId" = m.target_id
      FROM "deposit_bill_merge" m
      WHERE i."billId" = m.deposit_bill_id AND m.target_id IS NOT NULL
    `);

    // 押金台账改指首期周期账单（deposits.billId 为 varchar，需显式转文本比较）
    await queryRunner.query(`
      UPDATE "deposits" d
      SET "billId" = m.target_id
      FROM "deposit_bill_merge" m
      WHERE d."billId" = m.deposit_bill_id::text AND m.target_id IS NOT NULL
    `);

    // 原独立押金账单删除（无现金流、条目已随迁）
    await queryRunner.query(`
      DELETE FROM bills b
      USING "deposit_bill_merge" m
      WHERE b.id = m.deposit_bill_id AND m.target_id IS NOT NULL
    `);

    // 受影响首期账单重算总额与状态（多收→待退款、收齐→已收、缺读数保持待抄表）
    await queryRunner.query(`
      UPDATE bills b
      SET "totalAmount" = COALESCE(agg.total, 0),
          "confirmedAmount" = COALESCE(agg.confirmed, 0),
          "status" = (CASE
            WHEN b."paidAmount" > COALESCE(agg.total, 0) THEN 'REFUND_PENDING'
            WHEN b."paidAmount" = COALESCE(agg.total, 0) THEN 'PAID'
            WHEN b.status = 'PENDING' THEN 'PENDING'
            ELSE 'UNPAID' END)::"public"."bills_status_enum"
      FROM (
        SELECT "billId" AS bid, SUM(amount) AS total,
          SUM(CASE WHEN confirmation = 'CONFIRMED' THEN amount ELSE 0 END) AS confirmed
        FROM bill_items
        WHERE "deletedAt" IS NULL
        GROUP BY "billId"
      ) agg
      WHERE agg.bid = b.id
        AND b.id IN (
          SELECT target_id FROM "deposit_bill_merge" WHERE target_id IS NOT NULL
        )
    `);

    await queryRunner.query(`DROP TABLE "deposit_bill_merge"`);

    // 回填押金台账的条目关联（钥匙押金按名称前缀区分；billId 为 varchar 需显式转文本）
    await queryRunner.query(`
      UPDATE "deposits" d
      SET "itemId" = i.id
      FROM bill_items i
      WHERE i."billId"::text = d."billId"
        AND i.category = 'DEPOSIT'
        AND i."deletedAt" IS NULL
        AND (
          (d.type = 'KEY' AND i.name LIKE '钥匙%')
          OR (d.type <> 'KEY' AND i.name NOT LIKE '钥匙%')
        )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 尽力回滚：把合并进周期账单的未收押金条目拆回独立押金账单（仅适用于合并后未收款的情况）
    await queryRunner.query(`
      INSERT INTO bills ("leaseId", "billingDate", "dueDate", "status", "source",
        "totalAmount", "paidAmount", "confirmedAmount", "openingPaidAmount",
        "revision", "createdAt", "updatedAt")
      SELECT b."leaseId", i."periodStart", i."periodStart", 'UNPAID', 'DEPOSIT',
        i.amount, 0, i.amount, 0, 0, now(), now()
      FROM bill_items i
      JOIN bills b ON b.id = i."billId"
      WHERE i.category = 'DEPOSIT' AND b.source = 'PERIODIC'
        AND b.status IN ('UNPAID', 'PENDING')
    `);
    await queryRunner.query(`
      UPDATE bill_items i
      SET "billId" = nb.id
      FROM bills b, bills nb
      WHERE i."billId" = b.id AND i.category = 'DEPOSIT'
        AND b.source = 'PERIODIC' AND nb.source = 'DEPOSIT'
        AND nb."leaseId" = b."leaseId" AND nb."billingDate" = i."periodStart"
        AND nb."totalAmount" = i.amount
        AND b.status IN ('UNPAID', 'PENDING')
    `);
    await queryRunner.query(`ALTER TABLE "deposits" DROP COLUMN "itemId"`);
  }
}
