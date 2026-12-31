import type { MigrationInterface, QueryRunner } from 'typeorm';

/** 保留旧单栋配置供核对。迁移后仅用户总量生效，已有房间不改写。 */
export class OwnerRoomQuota1797638400037 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      LOCK TABLE platform_defaults,user_quotas,apartment_access,rooms IN SHARE ROW EXCLUSIVE MODE;
      CREATE TABLE owner_quota_baseline AS
      SELECT u.id, q.rooms AS override, d.rooms AS "defaultRooms",
        coalesce(q.apartments,d.apartments) AS slots,
        coalesce(q.rooms,d.rooms) AS rate,
        count(x."apartmentId") AS owned, coalesce(sum(x.rooms),0) AS allocated,
        bool_or(x.rooms=-1) AS unlimited
      FROM users u CROSS JOIN platform_defaults d
      LEFT JOIN user_quotas q ON q."userId"=u.id
      LEFT JOIN owned_apartments o ON o."userId"=u.id
      LEFT JOIN apartment_access x USING ("apartmentId")
      GROUP BY u.id,q.rooms,d.rooms,q.apartments,d.apartments;
      UPDATE platform_defaults SET rooms=CASE
        WHEN rooms=-1 OR (apartments=-1 AND rooms>0) THEN -1
        ELSE least(2147483647,rooms::bigint*greatest(1,apartments)) END;
      WITH limits AS (
        SELECT id,override,CASE
          WHEN unlimited OR (slots=-1 AND rate<>0) OR (rate=-1 AND (owned=0 OR slots>owned)) THEN -1
          ELSE least(2147483647,allocated+greatest(0,greatest(1,slots)-owned)*greatest(0,rate)) END AS capacity
        FROM owner_quota_baseline
      )
      INSERT INTO user_quotas("userId",rooms)
      SELECT id,capacity FROM limits CROSS JOIN platform_defaults d
      WHERE override IS NOT NULL OR capacity<>d.rooms
      ON CONFLICT ("userId") DO UPDATE SET rooms=excluded.rooms;

      CREATE OR REPLACE VIEW effective_quotas AS SELECT u.id,
        CASE WHEN a."userId" IS NOT NULL THEN -1 ELSE coalesce(q.apartments,d.apartments) END AS apartments,
        CASE WHEN a."userId" IS NOT NULL THEN -1 ELSE coalesce(q.members,d.members) END AS members,
        CASE WHEN a."userId" IS NOT NULL THEN -1 ELSE coalesce(q.rooms,d.rooms) END AS rooms,
        (SELECT count(*)::int FROM owned_apartments o WHERE o."userId"=u.id) owned,
        (SELECT count(*)::int FROM owned_apartments o JOIN rooms r USING ("apartmentId")
         WHERE o."userId"=u.id AND r."deletedAt" IS NULL) AS "ownedRooms"
      FROM users u CROSS JOIN platform_defaults d LEFT JOIN user_quotas q ON q."userId"=u.id
      LEFT JOIN system_admin a ON a."userId"=u.id;

      CREATE OR REPLACE VIEW apartment_usage AS
      SELECT x."apartmentId",x.members,
         CASE WHEN q.rooms<0 THEN -1 ELSE n.total+greatest(0,q.rooms-q."ownedRooms") END AS rooms,
         (SELECT count(*)::int FROM apartment_members m WHERE m."apartmentId"=x."apartmentId" AND m."endedAt" IS NULL) AS "memberCount",
         n.total AS "roomCount"
      FROM apartment_access x JOIN apartment_members owner ON owner.id=x."ownerMembershipId"
      JOIN effective_quotas q ON q.id=owner."userId"
      CROSS JOIN LATERAL (SELECT count(*)::int total FROM rooms r WHERE r."apartmentId"=x."apartmentId" AND r."deletedAt" IS NULL) n;

      CREATE OR REPLACE FUNCTION check_room_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE owner_id uuid;
      BEGIN
        IF NEW."deletedAt" IS NOT NULL OR (TG_OP='UPDATE' AND OLD."deletedAt" IS NULL AND OLD."apartmentId"=NEW."apartmentId") THEN RETURN NEW; END IF;
        SELECT m."userId" INTO owner_id FROM apartment_access x JOIN apartment_members m ON m.id=x."ownerMembershipId"
          WHERE x."apartmentId"=NEW."apartmentId" FOR SHARE OF x;
        IF owner_id IS NULL THEN RETURN NEW; END IF;
        PERFORM pg_advisory_xact_lock(hashtextextended(owner_id::text,2));
        IF EXISTS(SELECT FROM effective_quotas WHERE id=owner_id AND rooms>=0 AND "ownedRooms">rooms) THEN
          RAISE EXCEPTION USING ERRCODE='P4101', MESSAGE='所有者房间总数超出上限';
        END IF;
        RETURN NEW;
      END $$;
    `);
  }
  down(): Promise<void> {
    return Promise.reject(
      new Error('用户总量无法无损拆分到各栋，请从迁移前备份恢复'),
    );
  }
}
