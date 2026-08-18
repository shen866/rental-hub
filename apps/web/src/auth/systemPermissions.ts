/** 系统级权限串（平台运营侧，区别于组织内权限），与后端 system-permissions.ts 对齐 */
export const SYSTEM_PERMISSIONS = {
  SYSTEM_ORG_VIEW: 'system:org:view',
  SYSTEM_ORG_MANAGE: 'system:org:manage',
  SYSTEM_ORG_ROLE_MANAGE: 'system:org_role:manage',
  SYSTEM_USER_MANAGE: 'system:user:manage',
  SYSTEM_PLAN_MANAGE: 'system:plan:manage',
  SYSTEM_CONFIG_MANAGE: 'system:config:manage',
} as const;

export type SystemPermission =
  (typeof SYSTEM_PERMISSIONS)[keyof typeof SYSTEM_PERMISSIONS];

/** 系统角色 -> 系统权限映射 */
export const SYSTEM_ROLE_PERMISSIONS: Record<string, string[]> = {
  USER: [],
  ADMIN: ['system:*'],
  OPERATOR: [
    SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW,
    SYSTEM_PERMISSIONS.SYSTEM_ORG_MANAGE,
    SYSTEM_PERMISSIONS.SYSTEM_ORG_ROLE_MANAGE,
  ],
};

/** 判断是否拥有指定系统权限（system:* 为通配符） */
export function hasSystemPermission(
  systemRole: string | null | undefined,
  permission: string,
): boolean {
  const permissions = systemRole
    ? (SYSTEM_ROLE_PERMISSIONS[systemRole] ?? [])
    : [];
  return permissions.includes('system:*') || permissions.includes(permission);
}

/** 判断是否为系统用户（可进入平台运营后台） */
export function isSystemUser(systemRole: string | null | undefined): boolean {
  return systemRole === 'ADMIN' || systemRole === 'OPERATOR';
}
