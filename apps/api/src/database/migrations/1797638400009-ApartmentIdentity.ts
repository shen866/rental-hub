import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ApartmentIdentity1797638400009 implements MigrationInterface {
  /** 新表独立于存量授权。未核准的存量公寓不创建成员或授予任何平台权限。 */
  async up(runner: QueryRunner) {
    await runner.query(`
      ALTER TABLE system_state ADD COLUMN "apartmentMode" boolean NOT NULL DEFAULT false;
      ALTER TABLE users ADD COLUMN "activatedAt" timestamptz DEFAULT now();
      UPDATE users SET "activatedAt"="createdAt";
      CREATE TABLE platform_grants (
        "userId" uuid REFERENCES users, permission text NOT NULL,
        "grantedBy" uuid NOT NULL REFERENCES users, "grantedAt" timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY ("userId", permission)
      );
      CREATE TABLE account_tokens (
        "userId" uuid PRIMARY KEY REFERENCES users, digest text NOT NULL UNIQUE,
        "expiresAt" timestamptz NOT NULL, purpose text NOT NULL CHECK(purpose IN ('activate','reset'))
      );
      CREATE TABLE apartment_members (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "apartmentId" uuid NOT NULL REFERENCES apartments,
        "userId" uuid NOT NULL REFERENCES users, "sessionVersion" int NOT NULL DEFAULT 0,
        "joinedAt" timestamptz NOT NULL DEFAULT now(), "endedAt" timestamptz, "disabledAt" timestamptz,
        UNIQUE ("apartmentId",id)
      );
      CREATE UNIQUE INDEX apartment_member_active ON apartment_members("userId","apartmentId") WHERE "endedAt" IS NULL;
      CREATE TABLE apartment_access (
        "apartmentId" uuid PRIMARY KEY REFERENCES apartments, "ownerMembershipId" uuid NOT NULL,
        "accessVersion" int NOT NULL DEFAULT 0, suspended boolean NOT NULL DEFAULT false,
        "createdBy" uuid NOT NULL REFERENCES users, "requestId" uuid NOT NULL, "requestDigest" text NOT NULL,
        UNIQUE ("createdBy","requestId"),
        FOREIGN KEY ("apartmentId","ownerMembershipId") REFERENCES apartment_members("apartmentId",id)
      );
      CREATE TABLE apartment_settings (
        "apartmentId" uuid PRIMARY KEY REFERENCES apartment_access,
        "billingLeadDays" int NOT NULL DEFAULT 7 CHECK ("billingLeadDays" BETWEEN 0 AND 30),
        "meterReadingReminderDays" int NOT NULL DEFAULT 7 CHECK ("meterReadingReminderDays" BETWEEN 0 AND 30),
        "skipWorkOrderAcceptance" boolean NOT NULL DEFAULT false
      );
      ALTER TABLE apartment_settings ENABLE ROW LEVEL SECURITY;
      ALTER TABLE apartment_settings FORCE ROW LEVEL SECURITY;
      CREATE POLICY apartment_settings_scope ON apartment_settings
        USING ("apartmentId"=NULLIF(current_setting('app.apartment_id',true),'')::uuid)
        WITH CHECK ("apartmentId"=NULLIF(current_setting('app.apartment_id',true),'')::uuid);
      CREATE TABLE apartment_roles (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "apartmentId" uuid NOT NULL REFERENCES apartment_access,
        "retiredAt" timestamptz, code text NOT NULL CHECK(code <> 'owner'), name text NOT NULL, permissions text[] NOT NULL, system boolean NOT NULL,
        UNIQUE ("apartmentId",code), UNIQUE ("apartmentId",id)
      );
      CREATE UNIQUE INDEX apartment_role_name ON apartment_roles ("apartmentId",name) WHERE "retiredAt" IS NULL;
      CREATE TABLE apartment_invitations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "apartmentId" uuid NOT NULL REFERENCES apartment_access,
        digest text NOT NULL UNIQUE, "targetUserId" uuid NOT NULL REFERENCES users, "inviterMembershipId" uuid NOT NULL,
        "expiresAt" timestamptz NOT NULL DEFAULT now()+interval '7 days', "closedAt" timestamptz,
        UNIQUE ("apartmentId",id),
        FOREIGN KEY ("apartmentId","inviterMembershipId") REFERENCES apartment_members("apartmentId",id)
      );
      CREATE INDEX invitation_inbox ON apartment_invitations("targetUserId") WHERE "closedAt" IS NULL;
      ALTER TABLE operation_audits ADD COLUMN "apartmentId" uuid, ADD COLUMN "membershipId" uuid,
        ADD COLUMN scope text, ADD FOREIGN KEY ("apartmentId","membershipId") REFERENCES apartment_members("apartmentId",id);
      CREATE INDEX audit_apartment_time ON operation_audits("apartmentId","createdAt");
    `);
    for (const [kind, table] of [
      ['member', 'members'],
      ['invitation', 'invitations'],
    ]) {
      await runner.query(`
        CREATE TABLE apartment_${kind}_roles (
          "apartmentId" uuid NOT NULL, "subjectId" uuid NOT NULL, "roleId" uuid NOT NULL, "isPrimary" boolean NOT NULL,
          PRIMARY KEY ("apartmentId","subjectId","roleId"),
          FOREIGN KEY ("apartmentId","subjectId") REFERENCES apartment_${table}("apartmentId",id),
          FOREIGN KEY ("apartmentId","roleId") REFERENCES apartment_roles("apartmentId",id)
        );
        CREATE UNIQUE INDEX ${kind}_primary_role ON apartment_${kind}_roles("subjectId") WHERE "isPrimary";
      `);
    }
  }

  /** 已使用新版授权的库不允许退回全局身份模型。 */
  async down(runner: QueryRunner) {
    await runner.query(`
      DO $$ BEGIN IF EXISTS(SELECT FROM system_state WHERE "apartmentMode") OR EXISTS(SELECT FROM platform_grants)
        OR EXISTS(SELECT FROM apartment_members) THEN RAISE EXCEPTION '公寓身份已经启用，不允许降级'; END IF; END $$;
      ALTER TABLE operation_audits DROP COLUMN "apartmentId", DROP COLUMN "membershipId", DROP COLUMN scope;
      DROP TABLE apartment_invitation_roles, apartment_member_roles, apartment_invitations, apartment_roles,
        apartment_settings, apartment_access, apartment_members, account_tokens, platform_grants;
      ALTER TABLE users DROP COLUMN "activatedAt";
      ALTER TABLE system_state DROP COLUMN "apartmentMode";
    `);
  }
}
