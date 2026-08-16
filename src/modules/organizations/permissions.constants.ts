/** 组织内 RBAC 权限串常量 */
export const PERMISSIONS = {
  APARTMENT_VIEW: 'apartment:view',
  APARTMENT_MANAGE: 'apartment:manage',
  ROOM_VIEW: 'room:view',
  ROOM_MANAGE: 'room:manage',
  LEASE_VIEW: 'lease:view',
  LEASE_MANAGE: 'lease:manage',
  BILL_VIEW: 'bill:view',
  BILL_MANAGE: 'bill:manage',
  DEPOSIT_VIEW: 'deposit:view',
  DEPOSIT_MANAGE: 'deposit:manage',
  LANDLORD_VIEW: 'landlord:view',
  LANDLORD_MANAGE: 'landlord:manage',
  MASTER_LEASE_VIEW: 'master_lease:view',
  MASTER_LEASE_MANAGE: 'master_lease:manage',
  EXPENSE_VIEW: 'expense:view',
  EXPENSE_MANAGE: 'expense:manage',
  LEDGER_VIEW: 'ledger:view',
  ORG_MANAGE: 'org:manage',
  ORG_ROLE_MANAGE: 'org_role:manage',
  MEMBER_MANAGE: 'member:manage',
  PROVIDER_VIEW: 'provider:view',
  PROVIDER_MANAGE: 'provider:manage',
  AGENT_VIEW: 'agent:view',
  AGENT_MANAGE: 'agent:manage',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** 判断权限集合是否满足要求（'*' 为通配） */
export const hasPermission = (granted: string[], required: string): boolean =>
  granted.includes('*') || granted.includes(required);
