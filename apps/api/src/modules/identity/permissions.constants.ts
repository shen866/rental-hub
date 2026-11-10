/** 独立部署模式下的系统 RBAC 权限串常量 */
export const PERMISSIONS = {
  APARTMENT_VIEW: 'apartment:view',
  APARTMENT_MANAGE: 'apartment:manage',
  ROOM_VIEW: 'room:view',
  ROOM_MANAGE: 'room:manage',
  LEASE_VIEW: 'lease:view',
  LEASE_MANAGE: 'lease:manage',
  BILL_VIEW: 'bill:view',
  BILL_MANAGE: 'bill:manage',
  BILL_VOID: 'bill:void',
  BILL_WRITE_OFF: 'bill:write_off',
  CONTRACT_VOID: 'contract:void',
  METER_TRANSITION_CONFIRM: 'meter:transition_confirm',
  DEPOSIT_VIEW: 'deposit:view',
  DEPOSIT_MANAGE: 'deposit:manage',
  LANDLORD_VIEW: 'landlord:view',
  LANDLORD_MANAGE: 'landlord:manage',
  MASTER_LEASE_VIEW: 'master_lease:view',
  MASTER_LEASE_MANAGE: 'master_lease:manage',
  EXPENSE_VIEW: 'expense:view',
  EXPENSE_MANAGE: 'expense:manage',
  LEDGER_VIEW: 'ledger:view',
  WORK_ORDER_VIEW: 'work_order:view',
  WORK_ORDER_MANAGE: 'work_order:manage',
  REMINDER_VIEW: 'reminder:view',
  INVESTMENT_VIEW: 'investment:view',
  INVESTMENT_MANAGE: 'investment:manage',
  USER_MANAGE: 'user:manage',
  ROLE_MANAGE: 'role:manage',
  IMPORT_MANAGE: 'import:manage',
  DATA_EXPORT: 'data:export',
  OUTBOX_REPLAY: 'outbox:replay',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/** 判断权限集合是否满足要求（'*' 为通配） */
export const hasPermission = (granted: string[], required: string): boolean =>
  granted.includes('*') || granted.includes(required);
