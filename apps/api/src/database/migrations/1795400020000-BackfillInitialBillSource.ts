import { MigrationInterface, QueryRunner } from 'typeorm';

export class BackfillInitialBillSource1795400020000 implements MigrationInterface {
  name = 'BackfillInitialBillSource1795400020000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "bills" b
      SET "source" = 'INITIAL'
      FROM "leases" l
      WHERE b."leaseId" = l.id
        AND b."source" = 'PERIODIC'
        AND b."periodStart" = l."startDate"
        AND l."importHandover" IS NULL
    `);
    await queryRunner.query(`
      UPDATE "bills"
      SET "name" = CASE
        WHEN "name" = '历史未结账单' THEN '外部导入账单'
        WHEN "name" LIKE '% · 历史账单' THEN REPLACE("name", ' · 历史账单', ' · 外部导入账单')
        ELSE "name"
      END
      WHERE "source" = 'HISTORY'
    `);
  }

  /** 来源细分后无法还原全部历史命名，保留回填结果。 */
  async down(): Promise<void> {}
}
