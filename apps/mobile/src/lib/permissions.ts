import type { AuthUserDto } from '@rental-hub/api-client';

/** 与服务端 RBAC 约定一致：超级管理员权限为 *。 */
export function hasPermission(
  user: AuthUserDto | null,
  permission: string,
): boolean {
  const granted = user?.role?.permissions ?? [];
  return granted.includes('*') || granted.includes(permission);
}
