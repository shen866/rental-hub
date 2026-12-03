import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 按上海业务日保存房态与成本分摊；同日多次办理取日终状态。 */
export class RoomOperatingHistory1796947200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE leases ADD COLUMN "occupiedUntil" date');
    await runner.query(`UPDATE leases l SET "occupiedUntil"=r."handoverOn"
      FROM rooms r,checkouts c WHERE r.id=l."roomId" AND r.status='PENDING_MOVE_OUT'
      AND l.status IN ('TERMINATED','TERMINATED_EARLY') AND c."leaseId"=l.id
      AND c.status='SETTLED' AND c."terminateDate"+1=r."handoverOn"`);
    await runner.query(`CREATE TABLE room_operating_history (
       "roomId" uuid NOT NULL, since date NOT NULL, status text NOT NULL,
       "handoverOn" date, "shareRatio" numeric(10,6), PRIMARY KEY ("roomId",since))`);
    // 已有系统房间用签约、解除和换房的交接日期重建占用。来源不全时保留未知。
    await runner.query(`WITH native_rooms AS (
      SELECT r.* FROM rooms r WHERE r."importBatchId" IS NULL AND r."deletedAt" IS NULL
        AND r.status NOT IN ('PENDING_START','EXITED')
        AND NOT EXISTS (SELECT 1 FROM leases l WHERE l."roomId"=r.id AND
          (l.status='HANDED_OVER' OR (l.status IN ('TERMINATED','TERMINATED_EARLY') AND l."terminatedAt" IS NULL)))
    ), terms AS (
      SELECT l."roomId",l."startDate" AS opened,CASE
        WHEN l.status='RENEWED' THEN l."endDate"+1
        WHEN l.status IN ('TERMINATED','TERMINATED_EARLY') THEN COALESCE(l."occupiedUntil",
          (SELECT min(next."startDate") FROM checkouts c JOIN leases next ON next."tenantId"=l."tenantId"
             AND next."createdAt"=c."createdAt" AND next."startDate"=c."terminateDate"+1 AND next."roomId"<>l."roomId"
             WHERE c."leaseId"=l.id AND c.status='SETTLED'),
          (l."terminatedAt" AT TIME ZONE 'Asia/Shanghai')::date)
        END AS released
      FROM leases l JOIN native_rooms r ON r.id=l."roomId" WHERE l."deletedAt" IS NULL AND l.status NOT IN ('DRAFT','VOID')
    ), points AS (
      SELECT id, ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date AS day FROM native_rooms UNION SELECT "roomId",opened FROM terms
      UNION SELECT "roomId",released FROM terms WHERE released IS NOT NULL
    )
    INSERT INTO room_operating_history
    SELECT r.id,p.day,CASE WHEN EXISTS(SELECT 1 FROM terms t WHERE t."roomId"=r.id
      AND t.opened<=p.day AND (t.released IS NULL OR t.released>p.day)) THEN 'OCCUPIED' ELSE 'VACANT' END,
      NULL,CASE WHEN (r."updatedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date<=p.day THEN r."shareRatio" END
    FROM points p JOIN native_rooms r ON r.id=p.id WHERE p.day>=(r."createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Shanghai')::date AND p.day<=(now() AT TIME ZONE 'Asia/Shanghai')::date`);
    // 旧资料只回填能够确定的连续房态，过去未留痕的分摊比例保持未知。
    await runner.query(`INSERT INTO room_operating_history
      SELECT id, ("vacantSince" AT TIME ZONE 'Asia/Shanghai')::date, 'VACANT',NULL,NULL FROM rooms
      WHERE status='VACANT' AND "vacantSince" IS NOT NULL AND "deletedAt" IS NULL
        AND ("importBatchId" IS NULL OR "managedAt" IS NOT NULL)
      ON CONFLICT ("roomId",since) DO UPDATE SET status='VACANT', "handoverOn"=NULL`);
    await runner.query(`INSERT INTO room_operating_history
      SELECT id,(now() AT TIME ZONE 'Asia/Shanghai')::date,
        CASE WHEN "deletedAt" IS NOT NULL OR ("importBatchId" IS NOT NULL AND "managedAt" IS NULL)
          THEN 'EXITED' ELSE status::text END,"handoverOn","shareRatio" FROM rooms
      ON CONFLICT ("roomId",since) DO UPDATE SET status=EXCLUDED.status,"handoverOn"=EXCLUDED."handoverOn","shareRatio"=EXCLUDED."shareRatio"`);
    await runner.query(`CREATE FUNCTION record_room_operating_day() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO room_operating_history VALUES(NEW.id,(now() AT TIME ZONE 'Asia/Shanghai')::date,
          CASE WHEN NEW."deletedAt" IS NOT NULL OR (NEW."importBatchId" IS NOT NULL AND NEW."managedAt" IS NULL)
            THEN 'EXITED' ELSE NEW.status::text END,NEW."handoverOn",NEW."shareRatio")
        ON CONFLICT ("roomId",since) DO UPDATE SET status=EXCLUDED.status,"handoverOn"=EXCLUDED."handoverOn","shareRatio"=EXCLUDED."shareRatio";
        RETURN NEW;
      END $$`);
    await runner.query(`CREATE TRIGGER room_operating_day AFTER INSERT OR UPDATE OF status,"handoverOn","shareRatio","managedAt","deletedAt","importBatchId" ON rooms
      FOR EACH ROW EXECUTE FUNCTION record_room_operating_day()`);
  }
  async down(runner: QueryRunner) {
    await runner.query('DROP TRIGGER room_operating_day ON rooms');
    await runner.query('DROP FUNCTION record_room_operating_day()');
    await runner.query('DROP TABLE room_operating_history');
    await runner.query('ALTER TABLE leases DROP COLUMN "occupiedUntil"');
  }
}
