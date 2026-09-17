import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 租约编号：leases 增加 ref（非空、在用租约内唯一）。
 * 迁入租约沿用 import_handover 里的外部编号；其余租约按创建顺序接续 ZL 序列，
 * 起点取「迁入编号与既有 ZL 编号」中的最大序号，保证与运行时取号（最小空缺）衔接。
 */
export class LeaseRef1789900000000 implements MigrationInterface {
  name = 'LeaseRef1789900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "leases" ADD COLUMN "ref" varchar`);

    // 迁入租约：编号列与其外部编号保持一致
    await queryRunner.query(
      `UPDATE "leases" SET "ref" = "importHandover"->>'leaseRef'
       WHERE "ref" IS NULL AND "importHandover"->>'leaseRef' IS NOT NULL`,
    );

    // 其余租约（系统签约）：按创建顺序接续 ZL 序列，跳过已占用序号
    await queryRunner.query(`
      WITH max_used AS (
        SELECT COALESCE(MAX((SUBSTRING(ref FROM '[0-9]+$'))::bigint), 0) AS max_no
        FROM leases
        WHERE ref IS NOT NULL AND ref LIKE 'ZL%' AND ref ~ '^ZL[0-9]+$'
      ),
      pending AS (
        SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", id) AS rn
        FROM leases
        WHERE ref IS NULL
      )
      UPDATE leases l
      SET ref = 'ZL' || LPAD(((SELECT max_no FROM max_used) + p.rn)::text, 4, '0')
      FROM pending p
      WHERE l.id = p.id
    `);

    await queryRunner.query(
      `ALTER TABLE "leases" ALTER COLUMN "ref" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "uq_leases_ref" ON "leases" ("ref") WHERE "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "uq_leases_ref"`);
    await queryRunner.query(`ALTER TABLE "leases" DROP COLUMN "ref"`);
  }
}
