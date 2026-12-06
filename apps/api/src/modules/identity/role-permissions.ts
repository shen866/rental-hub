import type { EntityManager } from 'typeorm';
import { Role } from './entities/role.entity';

/** 调用方持有角色行锁或刚插入角色，替换权限与历史记录在同一事务内提交。 */
export async function replaceRolePermissions(
  manager: EntityManager,
  roleId: string,
  permissions: string[],
) {
  await manager.query('DELETE FROM role_permissions WHERE "roleId"=$1', [
    roleId,
  ]);
  if (permissions.length)
    await manager.query(
      `INSERT INTO role_permissions ("roleId", permission, position)
      SELECT $1, permission, position FROM unnest($2::text[]) WITH ORDINALITY p(permission,position)`,
      [roleId, permissions],
    );
}

/** 在调用方事务内保存角色和有序权限，返回与查询相同的权限集合。 */
export async function saveRoleWithPermissions(
  manager: EntityManager,
  input: Pick<Role, 'code' | 'name' | 'permissions'> & Partial<Role>,
) {
  const roles = manager.getRepository(Role);
  const role = await roles.save(roles.create(input));
  await replaceRolePermissions(manager, role.id, input.permissions);
  role.permissions = input.permissions;
  return role;
}
