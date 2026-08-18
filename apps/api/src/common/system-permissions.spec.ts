import { SystemRole } from '../modules/users/entities/user.entity';
import {
  getSystemPermissions,
  hasSystemPermission,
  isSystemAdmin,
  SYSTEM_PERMISSIONS,
} from './system-permissions';

describe('system-permissions', () => {
  it('ADMIN 拥有 system:* 通配权限', () => {
    expect(
      hasSystemPermission(SystemRole.ADMIN, SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW),
    ).toBe(true);
    expect(
      hasSystemPermission(
        SystemRole.ADMIN,
        SYSTEM_PERMISSIONS.SYSTEM_CONFIG_MANAGE,
      ),
    ).toBe(true);
    expect(isSystemAdmin(SystemRole.ADMIN)).toBe(true);
  });

  it('OPERATOR 只有组织相关的系统权限子集', () => {
    expect(
      hasSystemPermission(
        SystemRole.OPERATOR,
        SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW,
      ),
    ).toBe(true);
    expect(
      hasSystemPermission(
        SystemRole.OPERATOR,
        SYSTEM_PERMISSIONS.SYSTEM_ORG_MANAGE,
      ),
    ).toBe(true);
    expect(
      hasSystemPermission(
        SystemRole.OPERATOR,
        SYSTEM_PERMISSIONS.SYSTEM_ORG_ROLE_MANAGE,
      ),
    ).toBe(true);
    expect(
      hasSystemPermission(
        SystemRole.OPERATOR,
        SYSTEM_PERMISSIONS.SYSTEM_USER_MANAGE,
      ),
    ).toBe(false);
    expect(
      hasSystemPermission(
        SystemRole.OPERATOR,
        SYSTEM_PERMISSIONS.SYSTEM_PLAN_MANAGE,
      ),
    ).toBe(false);
    expect(
      hasSystemPermission(
        SystemRole.OPERATOR,
        SYSTEM_PERMISSIONS.SYSTEM_CONFIG_MANAGE,
      ),
    ).toBe(false);
    expect(isSystemAdmin(SystemRole.OPERATOR)).toBe(false);
  });

  it('USER 与空角色没有任何系统权限', () => {
    expect(getSystemPermissions(SystemRole.USER)).toEqual([]);
    expect(getSystemPermissions(null)).toEqual([]);
    expect(getSystemPermissions(undefined)).toEqual([]);
    expect(
      hasSystemPermission(SystemRole.USER, SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW),
    ).toBe(false);
    expect(hasSystemPermission(null, SYSTEM_PERMISSIONS.SYSTEM_ORG_VIEW)).toBe(
      false,
    );
  });
});
