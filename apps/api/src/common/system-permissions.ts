import { SystemRole } from '../modules/users/entities/user.entity';

/** 系统级权限串（平台运营侧，区别于组织内权限） */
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
export const SYSTEM_ROLE_PERMISSIONS: Record<SystemRole, string[]> = {
  [SystemRole.USER]: [],
  [SystemRole.ADMIN]: ['system:*'],
  [SystemRole.OPERATOR]: [
    SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW,
    SYSTEM_PERMISSIONS.SYSTEM_ORG_MANAGE,
    SYSTEM_PERMISSIONS.SYSTEM_ORG_ROLE_MANAGE,
  ],
};

/** 获取系统角色对应的权限列表 */
export const getSystemPermissions = (
  systemRole: SystemRole | null | undefined,
): string[] => {
  if (!systemRole) return [];
  return SYSTEM_ROLE_PERMISSIONS[systemRole] ?? [];
};

/** 判断是否拥有指定系统权限（system:* 为通配符） */
export const hasSystemPermission = (
  systemRole: SystemRole | null | undefined,
  permission: string,
): boolean => {
  const permissions = getSystemPermissions(systemRole);
  return permissions.includes('system:*') || permissions.includes(permission);
};

/** 判断是否为系统管理员（拥有全部系统权限） */
export const isSystemAdmin = (
  systemRole: SystemRole | null | undefined,
): boolean => {
  return systemRole === SystemRole.ADMIN;
};
