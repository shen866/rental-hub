import type { MigrationInterface, QueryRunner } from 'typeorm';

export class SystemRoles1797638400014 implements MigrationInterface {
  /** 多位管理员时必须先确认唯一交接人。旧账号保留已有容量，不自动扩权。 */
  async up(runner: QueryRunner) {
    await runner.query(`
 DO $$ BEGIN IF (SELECT count(*) FROM platform_grants WHERE permission='admin')>1 THEN
 RAISE EXCEPTION '请先确认唯一系统管理员并完成其他管理员的角色交接'; END IF; END $$;
 CREATE TABLE system_admin ("userId" uuid PRIMARY KEY REFERENCES users, singleton boolean UNIQUE NOT NULL DEFAULT true CHECK(singleton));
 INSERT INTO system_admin ("userId") SELECT "userId" FROM platform_grants WHERE permission='admin';
 CREATE TABLE phone_appeals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),"userId" uuid UNIQUE NOT NULL REFERENCES users,phone text NOT NULL,version int NOT NULL,"expiresAt" timestamptz NOT NULL DEFAULT now()+interval '1 day');
 CREATE TABLE platform_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE NOT NULL, description text NOT NULL DEFAULT '', permissions text[] NOT NULL);
 CREATE TABLE platform_user_roles("userId" uuid REFERENCES users, "roleId" uuid REFERENCES platform_roles, PRIMARY KEY("userId","roleId"));
 INSERT INTO platform_roles(name,permissions) VALUES
 ('运营管理员',ARRAY['overview','accounts','status','access','suspend','restore','quota','userQuota','apartmentQuota']),
 ('客服人员',ARRAY['accounts']),
 ('审计人员',ARRAY['overview','audit']),
 ('技术管理员',ARRAY['health','model','modelEdit','modelProbe']);
 CREATE TEMP TABLE legacy_roles ON COMMIT DROP AS
 SELECT "userId",array_agg(distinct p ORDER BY p) AS permissions FROM platform_grants CROSS JOIN LATERAL unnest(CASE permission
 WHEN 'accounts' THEN ARRAY['accounts','status'] WHEN 'access' THEN ARRAY['access','suspend','restore']
 WHEN 'model' THEN ARRAY['model','modelEdit','modelProbe'] WHEN 'grant-create' THEN ARRAY['accounts','userQuota'] ELSE ARRAY[permission] END) p
 WHERE permission IN ('accounts','access','grant-create','audit','model') AND "userId" NOT IN (SELECT "userId" FROM system_admin) GROUP BY "userId";
 INSERT INTO platform_roles(name,permissions) SELECT DISTINCT '迁移角色 · '||array_to_string(permissions,','),permissions FROM legacy_roles;
 INSERT INTO platform_user_roles SELECT l."userId",r.id FROM legacy_roles l JOIN platform_roles r USING(permissions) WHERE r.name LIKE '迁移角色 · %';
 CREATE VIEW platform_permissions AS SELECT "userId",'admin'::text permission FROM system_admin UNION SELECT "userId",unnest(permissions) FROM platform_user_roles JOIN platform_roles ON id="roleId";
 CREATE TABLE platform_defaults(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), apartments int NOT NULL DEFAULT 0 CHECK(apartments>=-1), members int NOT NULL DEFAULT 5 CHECK(members=-1 OR members>0), rooms int NOT NULL DEFAULT 50 CHECK(rooms>=-1));
 INSERT INTO platform_defaults DEFAULT VALUES;
 CREATE TABLE user_quotas("userId" uuid PRIMARY KEY REFERENCES users, apartments int CHECK(apartments>=-1),members int CHECK(members=-1 OR members>0), rooms int CHECK(rooms>=-1));
 CREATE VIEW owned_apartments AS SELECT m."userId", x."apartmentId" FROM apartment_access x JOIN apartment_members m ON m.id=x."ownerMembershipId" JOIN apartment_directory d ON d.id=x."apartmentId";
 INSERT INTO user_quotas("userId",apartments) SELECT id,CASE WHEN EXISTS(SELECT FROM platform_grants WHERE "userId"=u.id AND permission='create') THEN -1 ELSE (SELECT count(*) FROM owned_apartments WHERE "userId"=u.id) END FROM users u;
 CREATE VIEW effective_quotas AS SELECT u.id,
 CASE WHEN a."userId" IS NOT NULL THEN -1 ELSE coalesce(q.apartments,d.apartments) END AS apartments,
 CASE WHEN a."userId" IS NOT NULL THEN -1 ELSE coalesce(q.members,d.members) END AS members,
 CASE WHEN a."userId" IS NOT NULL THEN -1 ELSE coalesce(q.rooms,d.rooms) END AS rooms,
 (SELECT count(*)::int FROM owned_apartments o WHERE o."userId"=u.id) owned
 FROM users u CROSS JOIN platform_defaults d LEFT JOIN user_quotas q ON q."userId"=u.id LEFT JOIN system_admin a ON a."userId"=u.id;
 ALTER TABLE apartment_access ADD COLUMN members int NOT NULL DEFAULT -1 CHECK(members=-1 OR members>0), ADD COLUMN rooms int NOT NULL DEFAULT -1 CHECK(rooms>=-1);
 CREATE VIEW apartment_usage AS SELECT x."apartmentId",x.members,x.rooms,
 (SELECT count(*)::int FROM apartment_members m WHERE m."apartmentId"=x."apartmentId" AND m."endedAt" IS NULL) AS "memberCount",
 (SELECT count(*)::int FROM rooms r WHERE r."apartmentId"=x."apartmentId" AND r."deletedAt" IS NULL) AS "roomCount" FROM apartment_access x;
 ALTER TABLE apartment_invitations ALTER COLUMN "targetUserId" DROP NOT NULL, ADD COLUMN "targetPhone" text, ADD CHECK(num_nonnulls("targetUserId","targetPhone")=1);
 CREATE FUNCTION check_room_capacity() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE capacity int;
 BEGIN
 IF NEW."deletedAt" IS NOT NULL OR (TG_OP='UPDATE' AND OLD."deletedAt" IS NULL AND OLD."apartmentId"=NEW."apartmentId") THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW."apartmentId"::text,1)); SELECT rooms INTO capacity FROM apartment_access WHERE "apartmentId"=NEW."apartmentId";
 IF capacity>=0 AND (SELECT count(*) FROM rooms WHERE "apartmentId"=NEW."apartmentId" AND "deletedAt" IS NULL)>capacity THEN
 RAISE EXCEPTION USING ERRCODE='P4101', MESSAGE='房间数量超出上限'; END IF;
 RETURN NEW;
 END $$;
 CREATE TRIGGER room_capacity AFTER INSERT OR UPDATE OF "deletedAt","apartmentId" ON rooms FOR EACH ROW EXECUTE FUNCTION check_room_capacity();
 `);
  }
  down(): Promise<void> {
    throw new Error('系统角色启用后需从备份恢复');
  }
}
