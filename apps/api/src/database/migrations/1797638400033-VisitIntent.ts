import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VisitIntent1797638400033 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE leasing_visits ALTER COLUMN "roomId" DROP NOT NULL,
        ADD "originalRoomId" uuid, ADD "originalRoomNo" text, ADD region varchar(100), ADD layout varchar(100),
        ADD "minRent" integer, ADD "maxRent" integer;
      ALTER POLICY current_apartment ON leasing_visits WITH CHECK (
        "scopeId"=NULLIF(current_setting('app.apartment_id',true),'')::uuid
        AND ("roomId" IS NULL OR EXISTS (SELECT 1 FROM rooms r WHERE r.id=leasing_visits."roomId" AND r."scopeId"=leasing_visits."scopeId")));
      UPDATE leasing_visits v SET "originalRoomId"=v."roomId","originalRoomNo"=r."roomNo","roomId"=NULL
        FROM rooms r WHERE r.id=v."roomId";
      -- 同一联系人曾可同时预约多间房，历史记录保留原样。
      CREATE UNIQUE INDEX visit_contact_time ON leasing_visits("scopeId",phone,"startsAt")
        WHERE "closedAt" IS NULL AND "roomId" IS NULL AND "originalRoomNo" IS NULL;
    `);
  }
  async down(runner: QueryRunner) {
    // 已录入意向或原房间已删除时，禁止回滚丢失预约或意向信息。
    await runner.query(`
      LOCK TABLE leasing_visits IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS(SELECT 1 FROM leasing_visits WHERE ("originalRoomId" IS NULL AND "roomId" IS NULL)
          OR region IS NOT NULL OR layout IS NOT NULL OR "minRent" IS NOT NULL OR "maxRent" IS NOT NULL)
          THEN RAISE EXCEPTION '存在租房意向，不能无损回退到按房预约'; END IF;
      END $$;
      UPDATE leasing_visits SET "roomId"="originalRoomId" WHERE "originalRoomId" IS NOT NULL;
      ALTER POLICY current_apartment ON leasing_visits WITH CHECK (
        "scopeId"=NULLIF(current_setting('app.apartment_id',true),'')::uuid
        AND EXISTS (SELECT 1 FROM rooms r WHERE r.id=leasing_visits."roomId"));
      ALTER TABLE leasing_visits ALTER COLUMN "roomId" SET NOT NULL,
        DROP "originalRoomId",DROP "originalRoomNo",DROP region,DROP layout,DROP "minRent",DROP "maxRent";
    `);
  }
}
