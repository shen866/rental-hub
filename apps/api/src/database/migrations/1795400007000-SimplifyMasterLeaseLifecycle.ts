import { MigrationInterface, QueryRunner } from 'typeorm';

/** 保留历史列，迁移合同和公寓状态，取消交付与草稿流程。 */
export class SimplifyMasterLeaseLifecycle1795400007000 implements MigrationInterface {
  /** 清退进度独立于合同状态；历史草稿/作废档案保留但不继续参与经营。 */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "master_leases" ADD COLUMN "isTerminating" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_master_leases_apartment_occupying"`,
    );
    await queryRunner.query(
      `UPDATE "master_leases" SET "isTerminating" = true WHERE status = 'TERMINATING'`,
    );
    await queryRunner.query(`UPDATE "master_leases" SET status = CASE
      WHEN status IN ('DRAFT', 'VOID') THEN 'TERMINATED'
      WHEN status = 'RENEWED' THEN 'EXPIRED'
      WHEN status IN ('ACTIVE', 'TERMINATING') AND "endDate" < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Shanghai')::date THEN 'EXPIRED'
      WHEN status = 'TERMINATING' THEN 'ACTIVE'
      ELSE status::text END::master_leases_status_enum,
      "deletedAt" = CASE WHEN status IN ('DRAFT', 'VOID') THEN COALESCE("deletedAt", CURRENT_TIMESTAMP) ELSE "deletedAt" END`);
    await queryRunner.query(
      `ALTER TABLE "master_leases" ALTER COLUMN status SET DEFAULT 'ACTIVE'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_master_leases_apartment_occupying" ON "master_leases" ("apartmentId") WHERE status = 'ACTIVE' OR "isTerminating" = true`,
    );
    await queryRunner.query(`UPDATE apartments a SET status = CASE
      WHEN m.status = 'ACTIVE' THEN 'OPERATING'
      WHEN m.status = 'EXPIRED' THEN 'EXPIRED'
      WHEN m.status = 'TERMINATED' THEN 'TERMINATED'
      ELSE 'DRAFT' END::apartments_status_enum
      FROM master_leases m WHERE a."currentMasterLeaseId" = m.id::text AND m."deletedAt" IS NULL`);
    await queryRunner.query(
      `UPDATE apartments SET status = 'DRAFT' WHERE status IN ('PENDING_DELIVERY', 'DELIVERY_OVERDUE', 'DELIVERED')`,
    );
    await queryRunner.query(`UPDATE rooms r SET status = CASE WHEN a.status = 'OPERATING' THEN 'VACANT' ELSE 'PENDING_START' END::rooms_status_enum,
      "vacantSince" = CASE WHEN a.status = 'OPERATING' THEN CURRENT_TIMESTAMP ELSE NULL END
      FROM apartments a WHERE r."apartmentId"::text = a.id::text AND r.status = 'PENDING_HANDOVER'`);
  }

  /** 状态简化涉及历史分类，回滚保留数据，应用回滚前需恢复兼容版本。 */
  async down(): Promise<void> {}
}
