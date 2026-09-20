import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * 退租中状态数据修复：
 * 两阶段流程初版曾「发起退租即终止租约」，这些租约的验收单仍处待结算（INSPECTED），
 * 与现行语义（结算完成才终止）不一致。将存在待结算验收单的已终止租约回修为退租中，
 * 并清除其退租时间（终止时点以结算完成为准）。一次性修复，对干净库为空操作。
 */
export class RepairTerminatingLeases1789980000000 implements MigrationInterface {
  name = 'RepairTerminatingLeases1789980000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "leases" l
      SET "status" = 'TERMINATING', "terminatedAt" = NULL
      WHERE l."status" = 'TERMINATED'
        AND EXISTS (
          SELECT 1 FROM "checkouts" c
          WHERE c."leaseId" = l.id AND c."status" = 'INSPECTED'
        )
    `);
  }

  public async down(): Promise<void> {
    // 数据修复不可回退（回退会把已结算流程中的租约错置为已终止）
  }
}
