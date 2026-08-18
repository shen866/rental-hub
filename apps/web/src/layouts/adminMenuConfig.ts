export interface AdminMenuItem {
  key: string;
  path: string;
  label: string;
  /** 需要的系统权限，缺省表示所有系统用户可见 */
  permission?: string;
}

/** 运营后台侧边菜单配置 */
export const ADMIN_MENU_ITEMS: AdminMenuItem[] = [
  { key: '/admin', path: '/admin', label: '概览' },
  {
    key: '/admin/organizations',
    path: '/admin/organizations',
    label: '组织管理',
    permission: 'system:org:view',
  },
  {
    key: '/admin/users',
    path: '/admin/users',
    label: '用户管理',
    permission: 'system:user:manage',
  },
  {
    key: '/admin/preset-roles',
    path: '/admin/preset-roles',
    label: '预设角色',
    permission: 'system:org_role:manage',
  },
  {
    key: '/admin/plans',
    path: '/admin/plans',
    label: '套餐管理',
    permission: 'system:plan:manage',
  },
  {
    key: '/admin/configs',
    path: '/admin/configs',
    label: '系统配置',
    permission: 'system:config:manage',
  },
];
