import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 历史迁入重设计：批次为唯一导入单元（单工作表、提交即启用经营）。
 * - 旧流程「暂存待启用（STAGED）」数据不再有承接入口，整体清除（可重新按新流程导入）；
 * - 批次表改为保存解析后的行数据与逐行结果，删除原文件快照、来源与上下文哈希；
 * - 纠错覆盖层、修订历史、来源记录、批量结果等旧机制表整体移除。
 */
export class RedesignHistoryImport1789570000000 implements MigrationInterface {
  name = 'RedesignHistoryImport1789570000000';

  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      DELETE FROM deposit_transactions WHERE "depositId" IN (
        SELECT d.id FROM deposits d
        JOIN leases l ON l.id = d."leaseId"
        WHERE l."importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM deposits WHERE "leaseId" IN (
        SELECT id FROM leases WHERE "importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM payments WHERE "billId" IN (
        SELECT b.id FROM bills b
        JOIN leases l ON l.id = b."leaseId"
        WHERE l."importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM bill_items WHERE "billId" IN (
        SELECT b.id FROM bills b
        JOIN leases l ON l.id = b."leaseId"
        WHERE l."importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM bills WHERE "leaseId" IN (
        SELECT id FROM leases WHERE "importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM meter_readings WHERE "leaseId" IN (
        SELECT id FROM leases WHERE "importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM lease_fees WHERE "leaseId" IN (
        SELECT id FROM leases WHERE "importHandover"->>'managementStatus' = 'STAGED'
      )
    `);
    await runner.query(`
      DELETE FROM leases WHERE "importHandover"->>'managementStatus' = 'STAGED'
    `);
    await runner.query(
      `DELETE FROM import_batches WHERE status <> 'COMPLETED'`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "options"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "contextHash"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "filePath"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "stats"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "successRows"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN IF NOT EXISTS "fileName" varchar NOT NULL DEFAULT '历史批次'`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN IF NOT EXISTS "rows" jsonb`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN IF NOT EXISTS "result" jsonb`,
    );
    for (const table of [
      'import_corrections',
      'import_revisions',
      'import_records',
      'import_links',
      'import_sources',
      'import_bulk_results',
    ])
      await runner.query(`DROP TABLE IF EXISTS "${table}"`);
  }

  /** 结构可回退，旧数据（来源记录、原始文件、STAGED 租约）不可恢复 */
  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "result"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "rows"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" DROP COLUMN IF EXISTS "fileName"`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN "successRows" int NOT NULL DEFAULT 0`,
    );
    await runner.query(`ALTER TABLE "import_batches" ADD COLUMN "stats" jsonb`);
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN "filePath" varchar`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN "contextHash" varchar`,
    );
    await runner.query(
      `ALTER TABLE "import_batches" ADD COLUMN "options" jsonb`,
    );
  }
}
