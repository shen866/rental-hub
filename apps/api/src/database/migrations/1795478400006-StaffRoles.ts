import type { MigrationInterface, QueryRunner } from 'typeorm';

export class StaffRoles1795478400006 implements MigrationInterface {
  /** 保留已有账号的角色关联。所有者不唯一时停止升级，由部署方指定接任者。 */
  async up(query: QueryRunner) {
    await query.query(`
      INSERT INTO roles (code, name, permissions, system)
      VALUES ('owner', '所有者', ARRAY['*'], true) ON CONFLICT (code) DO NOTHING;
      DO $$ DECLARE owner_id uuid; total integer; active integer; BEGIN
        SELECT id INTO STRICT owner_id FROM roles WHERE code = 'owner';
        SELECT count(*), count(*) FILTER (WHERE "disabledAt" IS NULL)
          INTO total, active FROM users WHERE "roleId" = owner_id;
        IF total > 1 OR (EXISTS (SELECT 1 FROM system_state WHERE initialized) AND active <> 1)
          THEN RAISE EXCEPTION '请在升级前指定唯一启用的所有者，调整其他所有者账号的角色'; END IF;
        EXECUTE format('CREATE UNIQUE INDEX users_single_owner ON users ("roleId") WHERE "roleId" = %L', owner_id);
        EXECUTE format('ALTER TABLE users ADD CONSTRAINT active_owner CHECK ("roleId" IS DISTINCT FROM %L OR "disabledAt" IS NULL)', owner_id);
      END $$;
      CREATE FUNCTION check_owner_retained() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF EXISTS (SELECT 1 FROM roles WHERE id = OLD."roleId" AND code = 'owner')
          AND EXISTS (SELECT 1 FROM system_state WHERE initialized)
          AND NOT EXISTS (SELECT 1 FROM users WHERE "roleId" = OLD."roleId" AND "disabledAt" IS NULL)
          THEN RAISE EXCEPTION '已初始化系统必须保留一位启用的所有者'; END IF;
        RETURN NULL;
      END $$;
      CREATE CONSTRAINT TRIGGER owner_retained AFTER UPDATE OF "roleId" OR DELETE ON users
        DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_owner_retained();
      UPDATE roles SET code = 'operator' WHERE system AND code = 'manager';
      UPDATE roles SET system = false WHERE system AND code IN ('finance', 'readonly');
      UPDATE roles SET permissions = ARRAY(
        SELECT DISTINCT permission FROM unnest(permissions
          || CASE WHEN 'bill:manage' = ANY(permissions) THEN ARRAY['meter:record','payment:collect','payment:refund'] ELSE ARRAY[]::text[] END
          || CASE WHEN 'room:manage' = ANY(permissions) THEN ARRAY['room:edit'] ELSE ARRAY[]::text[] END
          || CASE WHEN 'lease:manage' = ANY(permissions) THEN ARRAY['lease:correct'] ELSE ARRAY[]::text[] END
          || CASE WHEN permissions && ARRAY['lease:manage','master_lease:manage'] THEN ARRAY['checkout:void'] ELSE ARRAY[]::text[] END
          || CASE WHEN 'work_order:manage' = ANY(permissions) THEN ARRAY['work_order:accept'] ELSE ARRAY[]::text[] END
        ) permission WHERE permission <> ALL(ARRAY['*','deposit:manage','role:manage','user:manage','import:manage','data:export','outbox:replay','master_lease:exit','ownership:transfer'])
      ) WHERE NOT system;
    `);
  }

  down(): Promise<void> {
    throw new Error('岗位权限升级保留成员身份，回退请恢复升级前备份');
  }
}
