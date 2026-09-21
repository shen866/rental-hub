import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 账单编号与自解释名称：
 * - bills 增加 ref（非空、在用账单内唯一）：ZD + 出账年月 + 4 位序号（ZD2026090001），
 *   存量按出账月份分组、组内按创建顺序从 0001 接续，与运行时取号（月内最小空缺）衔接；
 * - name 增强为「归属场所 + 核心名」——「公寓名 房号 · YYYY-MM 账期」，周期账单跨月时
 *   取租金条目费用周期的月份区间（YYYY-MM~YYYY-MM）；与 utils/bill-name、bill-ref 口径一致。
 */
export class AddBillRefAndDisplayName1790100000000 implements MigrationInterface {
  name = 'AddBillRefAndDisplayName1790100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "bills" ADD "ref" varchar`);

    // 编号回填：按出账月份分组，组内按创建顺序接续序号
    await queryRunner.query(`
      WITH pending AS (
        SELECT id,
               to_char("billingDate", 'YYYYMM') AS ym,
               ROW_NUMBER() OVER (
                 PARTITION BY to_char("billingDate", 'YYYYMM')
                 ORDER BY "createdAt", id
               ) AS rn
        FROM "bills"
      )
      UPDATE "bills" b
      SET "ref" = 'ZD' || p.ym || LPAD(p.rn::text, 4, '0')
      FROM pending p
      WHERE b.id = p.id
    `);

    // 名称回填：与 billDisplayNameOf 命名口径一致（归属场所 + 来源核心名 + 周期区间）
    await queryRunner.query(`
      UPDATE "bills" b
      SET "name" =
        apt.name || ' ' || r."roomNo" || ' · ' ||
        CASE b.source
          WHEN 'SETTLEMENT' THEN '退租结算'
          WHEN 'HISTORY' THEN '历史账单'
          WHEN 'DEPOSIT' THEN COALESCE((
            SELECT i.name FROM "bill_items" i
            WHERE i."billId" = b.id AND i.category = 'DEPOSIT' AND i."deletedAt" IS NULL
            ORDER BY i."periodStart" NULLS LAST, i.id
            LIMIT 1
          ), '押金')
          ELSE COALESCE((
            SELECT CASE
              WHEN to_char(i."periodStart", 'YYYY-MM') = to_char(i."periodEnd", 'YYYY-MM')
                THEN to_char(i."periodStart", 'YYYY-MM') || ' 账期'
              ELSE to_char(i."periodStart", 'YYYY-MM') || '~' ||
                   to_char(i."periodEnd", 'YYYY-MM') || ' 账期'
            END
            FROM "bill_items" i
            WHERE i."billId" = b.id AND i.category = 'RENT' AND i."deletedAt" IS NULL
            ORDER BY i."periodStart" NULLS LAST, i.id
            LIMIT 1
          ), to_char(b."billingDate", 'YYYY-MM') || ' 账期')
        END
      FROM "leases" l
      JOIN "rooms" r ON r.id = l."roomId"
      JOIN "apartments" apt ON apt.id = r."apartmentId"
      WHERE l.id = b."leaseId"
    `);

    await queryRunner.query(
      `ALTER TABLE "bills" ALTER COLUMN "ref" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_bills_ref" ON "bills" ("ref") WHERE "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_bills_ref"`);
    await queryRunner.query(`ALTER TABLE "bills" DROP COLUMN "ref"`);
  }
}
