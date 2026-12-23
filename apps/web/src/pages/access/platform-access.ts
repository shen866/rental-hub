import {
  TeamOutline,
  UserOutline,
  MessageOutline,
  AppstoreOutline,
  LocationOutline,
  FileOutline,
  SetOutline,
} from 'antd-mobile-icons';

/** 入口和子页使用相同的授权规则。 */
export function platformAccess(grants: string[]) {
  const can = (name: string) =>
    grants.includes('admin') || grants.includes(name);
  const items = [
    {
      key: 'accounts',
      icon: UserOutline,
      label: '用户管理',
      description: '手机号、系统角色与公寓额度',
      allowed: can('accounts'),
    },
    {
      key: 'roles',
      icon: TeamOutline,
      label: '角色管理',
      description: '按职责组合功能权限',
      allowed: can('roles'),
    },
    {
      key: 'quotas',
      icon: SetOutline,
      label: '配额管理',
      description: '用户公寓上限与新建公寓额度',
      allowed: can('quota') || (can('accounts') && can('userQuota')),
    },
    {
      key: 'apartments',
      icon: LocationOutline,
      label: '公寓管理',
      description: '核对公寓信息、停用与恢复访问',
      allowed: can('access'),
    },
    {
      key: 'audit',
      icon: FileOutline,
      label: '操作审计',
      description: '查询平台操作、经办人和变更原因',
      allowed: can('audit'),
    },
    {
      key: 'sms',
      icon: MessageOutline,
      label: '短信验证码',
      description: '配置发送接口与测试短信',
      allowed: can('admin'),
    },
    {
      key: 'model',
      icon: AppstoreOutline,
      label: '智能导入模型配置',
      description: '维护模型与连接设置',
      allowed: can('model'),
    },
  ].filter((item) => item.allowed);

  return { can, items };
}
