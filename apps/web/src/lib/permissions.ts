import type { SessionUser } from '../auth/AuthContext';

/** 与服务端 RBAC 约定一致：公寓所有者权限为 *。 */
export function hasPermission(
  user: SessionUser | null,
  permission: string,
): boolean {
  const granted = user?.role?.permissions ?? [];
  return granted.includes('*') || granted.includes(permission);
}
