import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 补齐现有的未来入住与未结算退租意向，普通退租须办结后才释放房间。 */
export class RoomHandoverDate1796688000001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE rooms ADD COLUMN "handoverOn" date');
    await runner.query(`UPDATE rooms r SET
      status = CASE WHEN l."checkoutPlan" IS NOT NULL THEN 'PENDING_MOVE_OUT' ELSE 'PENDING_MOVE_IN' END::rooms_status_enum,
      "handoverOn" = CASE WHEN l."checkoutPlan" IS NULL THEN l."startDate" END
      FROM leases l WHERE l."roomId" = r.id AND l."deletedAt" IS NULL AND r.status = 'OCCUPIED'
      AND l.status IN ('PENDING_PAYMENT','ACTIVE','RENEWING','EXPIRED')
      AND (l."checkoutPlan" IS NOT NULL OR l."startDate" > (now() AT TIME ZONE 'Asia/Shanghai')::date)`);
  }

  async down(runner: QueryRunner) {
    await runner.query(`UPDATE rooms SET status = CASE WHEN status = 'PENDING_MOVE_OUT' AND "handoverOn" IS NOT NULL THEN 'VACANT' ELSE 'OCCUPIED' END::rooms_status_enum
      WHERE status IN ('PENDING_MOVE_IN', 'PENDING_MOVE_OUT')`);
    await runner.query('ALTER TABLE rooms DROP COLUMN "handoverOn"');
  }
}
