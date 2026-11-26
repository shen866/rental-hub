import type { QueryRunner } from 'typeorm';
import { AppDataSource } from '../src/database/data-source';
import { StaffRoles1795478400006 } from '../src/database/migrations/1795478400006-StaffRoles';

/** 在独立事务内重建旧版角色数据，回滚后不影响已执行完整迁移的测试库。 */
describe('存量岗位升级', () => {
  let query: QueryRunner;
  beforeAll(() => AppDataSource.initialize());
  afterAll(() => AppDataSource.destroy());
  beforeEach(async () => {
    query = AppDataSource.createQueryRunner();
    await query.startTransaction();
    await query.query(`
      CREATE SCHEMA legacy_team;
      SET LOCAL search_path TO legacy_team, public;
      CREATE TABLE roles (LIKE public.roles INCLUDING DEFAULTS, UNIQUE(code));
      CREATE TABLE users ("roleId" uuid, "disabledAt" timestamptz);
      CREATE TABLE system_state (initialized boolean);
      INSERT INTO system_state VALUES (true);
      INSERT INTO roles (code,name,permissions,system) VALUES
        ('owner','所有者',ARRAY['*'],true), ('manager','管家',ARRAY['import:manage'],true),
        ('finance','财务',ARRAY['bill:manage','import:manage'],true),
        ('readonly','只读成员',ARRAY['bill:view'],true);
      INSERT INTO users ("roleId") SELECT id FROM roles;
    `);
  });
  afterEach(async () => {
    await query.rollbackTransaction();
    await query.release();
  });
  it('保留角色关联、财务与只读的岗位性质和授权边界', async () => {
    await new StaffRoles1795478400006().up(query);
    const rows = await query.query(
      'SELECT code,system,permissions FROM users JOIN roles ON roles.id=users."roleId"',
    );
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'operator', system: true }),
        { code: 'readonly', system: false, permissions: ['bill:view'] },
        {
          code: 'finance',
          system: false,
          permissions: expect.arrayContaining([
            'bill:manage',
            'payment:collect',
            'payment:refund',
          ]),
        },
      ]),
    );
    expect(
      await query.query(
        "SELECT 1 FROM roles WHERE code='finance' AND 'import:manage'=ANY(permissions)",
      ),
    ).toHaveLength(0);
  });
  it('多个所有者阻止升级，保留归属决定给部署方', async () => {
    await query.query(
      'INSERT INTO users ("roleId") SELECT id FROM roles WHERE code=\'owner\'',
    );
    await expect(new StaffRoles1795478400006().up(query)).rejects.toThrow(
      '唯一启用的所有者',
    );
  });
});
