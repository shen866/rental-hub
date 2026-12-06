import type { MigrationInterface, QueryRunner } from 'typeorm';

const formerExclusive =
  "'PENDING_PAYMENT','ACTIVE','RENEWING','EXPIRED','TERMINATING'";

/** 从同笔换房结算或迁入交接记录恢复合同日期，保留账务和后续房间使用记录。 */
export class TransferContractDates1797120000001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`CREATE TEMP TABLE transfer_contract_dates ON COMMIT DROP AS
      SELECT prior.id, successor.id AS successor, successor."startDate" AS starts
      FROM checkouts c JOIN leases prior ON prior.id=c."leaseId"
      JOIN leases successor ON successor."tenantId"=prior."tenantId"
        AND successor."createdAt"=c."createdAt" AND successor."startDate"=c."terminateDate"+1
        AND successor."roomId"<>prior."roomId"
      WHERE c.status='SETTLED' AND c."terminationReason"='MUTUAL'
        AND prior.status IN ('TERMINATED','TERMINATED_EARLY') AND prior."deletedAt" IS NULL
      UNION
      SELECT l.id,NULL::uuid,l."occupiedUntil" FROM leases l
      WHERE l."importHandover"->>'occupancy'='换房待交接' AND l."occupiedUntil" IS NOT NULL
        AND l.status IN ('TERMINATED','TERMINATED_EARLY') AND l."deletedAt" IS NULL`);
    await runner.query(
      'ALTER TABLE leases ADD COLUMN "transferFromLeaseId" uuid CONSTRAINT fk_leases_transfer_from REFERENCES leases(id)',
    );
    await runner.query(
      'CREATE UNIQUE INDEX uq_leases_transfer_from ON leases ("transferFromLeaseId") WHERE "transferFromLeaseId" IS NOT NULL',
    );
    await runner.query(
      `UPDATE leases l SET "transferFromLeaseId"=t.id FROM transfer_contract_dates t WHERE l.id=t.successor`,
    );
    await runner.query(`UPDATE leases l SET "endDate"=t.starts-1,
      status=CASE WHEN t.starts>(now() AT TIME ZONE 'Asia/Shanghai')::date AND r.status='PENDING_MOVE_OUT'
        AND r."handoverOn"=t.starts THEN CASE WHEN l.status='TERMINATED_EARLY' THEN 'TRANSFER_OUT_EARLY' ELSE 'TRANSFER_OUT' END::leases_status_enum
        ELSE l.status END,
      "terminatedAt"=CASE WHEN t.starts>(now() AT TIME ZONE 'Asia/Shanghai')::date AND r.status='PENDING_MOVE_OUT'
        AND r."handoverOn"=t.starts THEN NULL ELSE t.starts::timestamp AT TIME ZONE 'Asia/Shanghai' END
      FROM transfer_contract_dates t,rooms r WHERE l.id=t.id AND r.id=l."roomId"`);
    await runner.query(`UPDATE leases l SET status='PENDING_START' FROM rooms r
      WHERE r.id=l."roomId" AND r.status='PENDING_MOVE_IN' AND r."handoverOn"=l."startDate"
        AND l.status='ACTIVE' AND l."deletedAt" IS NULL AND l."startDate">(now() AT TIME ZONE 'Asia/Shanghai')::date
        AND (EXISTS (SELECT 1 FROM transfer_contract_dates t WHERE t.successor=l.id)
          OR l."importHandover"->>'occupancy'='待入住')`);
    // 停机跨交接日升级时，合同日期已到，旧版房态任务可能尚未执行。
    await runner.query(`UPDATE rooms r SET status='VACANT', "vacantSince"=t.starts::timestamp AT TIME ZONE 'Asia/Shanghai', "handoverOn"=NULL
      FROM leases l JOIN transfer_contract_dates t ON t.id=l.id
      WHERE r.id=l."roomId" AND r.status='PENDING_MOVE_OUT' AND r."handoverOn"=t.starts
        AND t.starts<=(now() AT TIME ZONE 'Asia/Shanghai')::date
        AND NOT EXISTS (SELECT 1 FROM leases other WHERE other."roomId"=r.id AND other."deletedAt" IS NULL AND other.status IN (${formerExclusive}))`);
    await runner.query(`UPDATE rooms r SET status='OCCUPIED', "handoverOn"=NULL, "vacantSince"=NULL
      FROM leases l WHERE r.id=l."roomId" AND r.status='PENDING_MOVE_IN' AND r."handoverOn"=l."startDate"
        AND l.status='ACTIVE' AND l."deletedAt" IS NULL AND l."startDate"<=(now() AT TIME ZONE 'Asia/Shanghai')::date
        AND (l."transferFromLeaseId" IS NOT NULL OR l."importHandover"->>'occupancy'='待入住')`);
    await runner.query('DROP INDEX uq_leases_room_active');
    await runner.query(
      `CREATE UNIQUE INDEX uq_leases_room_active ON leases ("roomId") WHERE status IN (${formerExclusive},'PENDING_START','TRANSFER_OUT','TRANSFER_OUT_EARLY')`,
    );
    await runner.query('ALTER TABLE leases DROP COLUMN "occupiedUntil"');
  }

  /** 回退时从当前合同日期复原旧格式，不撤销已办结的收退。 */
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE leases DROP COLUMN "transferFromLeaseId"');
    await runner.query('ALTER TABLE leases ADD COLUMN "occupiedUntil" date');
    await runner.query(`UPDATE leases SET "occupiedUntil"="endDate"+1,
      "terminatedAt"=COALESCE((SELECT max(c."createdAt") AT TIME ZONE 'UTC' FROM checkouts c WHERE c."leaseId"=leases.id AND c.status='SETTLED'),now()),
      status=CASE WHEN status='TRANSFER_OUT_EARLY' THEN 'TERMINATED_EARLY' ELSE 'TERMINATED' END::leases_status_enum
      WHERE status IN ('TRANSFER_OUT','TRANSFER_OUT_EARLY')`);
    await runner.query(
      "UPDATE leases SET status='ACTIVE' WHERE status='PENDING_START'",
    );
    await runner.query('DROP INDEX uq_leases_room_active');
    await runner.query(
      `CREATE UNIQUE INDEX uq_leases_room_active ON leases ("roomId") WHERE status IN (${formerExclusive})`,
    );
  }
}
