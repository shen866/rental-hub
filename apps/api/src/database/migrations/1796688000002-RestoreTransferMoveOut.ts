import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 旧版换房在结算时立即释放旧房。只回填能唯一配对、尚未交接且未被再次使用的旧房。 */
export class RestoreTransferMoveOut1796688000002 implements MigrationInterface {
  async up(runner: QueryRunner) {
    // 两个 createdAt 的数据库默认值均为事务开始时间。即使押金为零，也能识别同一笔换房。
    await runner.query(`WITH transfers AS (
      SELECT prior."roomId" AS room_id, successor."startDate" AS handover_on,
        count(*) OVER (PARTITION BY prior."roomId") AS source_matches,
        count(*) OVER (PARTITION BY successor.id) AS target_matches
      FROM checkouts checkout
      JOIN leases prior ON prior.id = checkout."leaseId"
      JOIN leases successor ON successor."tenantId" = prior."tenantId"
        AND successor."createdAt" = checkout."createdAt"
        AND successor."startDate" = checkout."terminateDate" + 1
        AND successor."roomId" <> prior."roomId"
      JOIN rooms target ON target.id = successor."roomId"
      WHERE checkout.status = 'SETTLED' AND checkout."terminationReason" = 'MUTUAL'
        AND prior.status IN ('TERMINATED', 'TERMINATED_EARLY') AND prior."deletedAt" IS NULL
        AND successor.status = 'ACTIVE' AND successor."deletedAt" IS NULL
        AND target.status = 'PENDING_MOVE_IN' AND target."handoverOn" = successor."startDate"
        AND successor."startDate" > (now() AT TIME ZONE 'Asia/Shanghai')::date
        AND NOT EXISTS (
          SELECT 1 FROM leases other WHERE other."roomId" = prior."roomId" AND other.id <> prior.id
            AND (other."createdAt" >= checkout."createdAt" OR
              (other."deletedAt" IS NULL AND other.status IN ('PENDING_PAYMENT','ACTIVE','RENEWING','EXPIRED')))
        )
    )
    UPDATE rooms room SET status = 'PENDING_MOVE_OUT', "handoverOn" = transfers.handover_on,
      "vacantSince" = NULL, "updatedAt" = now()
    FROM transfers WHERE room.id = transfers.room_id AND source_matches = 1 AND target_matches = 1
      AND room.status = 'VACANT' AND room."handoverOn" IS NULL AND room."deletedAt" IS NULL`);
  }

  async down() {
    // 不撤销已核实的业务事实。回退交接日期迁移时统一转换旧版房态。
  }
}
