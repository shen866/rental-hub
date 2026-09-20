import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 账单名称数据模型重设计：
 * bills 增加 name 字段，按来源语义命名（账期概念不适用于全部账单来源）——
 * - 周期账单（PERIODIC）：「YYYY-MM 账期」，账期即出账日期所在月；
 * - 退租结算（SETTLEMENT）：「退租结算」，时点性账单无账期概念；
 * - 押金账单（DEPOSIT）：取押金条目名（如「房间押金」「钥匙押金」），缺失回退「押金」；
 * - 历史账单（HISTORY）：「历史账单」（存量迁入）。
 * 与 utils/bill-name 的 billDisplayNameOf 口径一致，建单路径此后均写入 name。
 */
export class AddBillName1789950000000 implements MigrationInterface {
  name = 'AddBillName1789950000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "bills" ADD "name" varchar`);
    // 存量回填：与 billDisplayNameOf 命名口径一致
    await queryRunner.query(`
      UPDATE "bills" b
      SET "name" = CASE b.source
        WHEN 'SETTLEMENT' THEN '退租结算'
        WHEN 'HISTORY' THEN '历史账单'
        WHEN 'DEPOSIT' THEN COALESCE((
          SELECT i.name FROM "bill_items" i
          WHERE i."billId" = b.id AND i.category = 'DEPOSIT' AND i."deletedAt" IS NULL
          ORDER BY i."periodStart" NULLS LAST, i.id
          LIMIT 1
        ), '押金')
        ELSE to_char(b."billingDate", 'YYYY-MM') || ' 账期'
      END
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "bills" DROP COLUMN "name"`);
  }
}
