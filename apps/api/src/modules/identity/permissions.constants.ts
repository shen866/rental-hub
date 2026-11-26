/** 独立部署模式下的系统 RBAC 权限串常量 */
export const PERMISSIONS = {
  MASTER_METER_RECORD: 'master_meter:record',
  ROOM_EDIT: 'room:edit',
  METER_RECORD: 'meter:record',
  PAYMENT_COLLECT: 'payment:collect',
  PAYMENT_REFUND: 'payment:refund',
  CHECKOUT_VOID: 'checkout:void',
  WORK_ORDER_ACCEPT: 'work_order:accept',
  MASTER_LEASE_EXIT: 'master_lease:exit',
  OWNERSHIP_TRANSFER: 'ownership:transfer',
  LEASE_CORRECT: 'lease:correct',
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
  USER_MANAGE: 'user:manage',
  ROLE_MANAGE: 'role:manage',
  IMPORT_MANAGE: 'import:manage',
  DATA_EXPORT: 'data:export',
  OUTBOX_REPLAY: 'outbox:replay',
} as const;

/** 自定义岗位可以获得的业务权限。团队授权和整库操作归系统角色。 */
const reservedPermissions = new Set<string>([
  PERMISSIONS.USER_MANAGE,
  PERMISSIONS.ROLE_MANAGE,
  PERMISSIONS.IMPORT_MANAGE,
  PERMISSIONS.DATA_EXPORT,
  PERMISSIONS.OUTBOX_REPLAY,
  PERMISSIONS.OWNERSHIP_TRANSFER,
  PERMISSIONS.MASTER_LEASE_EXIT,
]);
export const employeePermissionCatalog = Object.values(PERMISSIONS).filter(
  (permission) => !reservedPermissions.has(permission),
);

/** 对存量配置也按系统身份限制特权，所有者自动拥有未来新增能力。 */
export function effectivePermissions(role: {
  code: string;
  system: boolean;
  permissions: string[];
}) {
  if (role.system && role.code === 'owner') return ['*'];
  const administrator = role.system && role.code === 'administrator';
  return role.permissions.filter(
    (permission) =>
      (employeePermissionCatalog as readonly string[]).includes(permission) ||
      (administrator && permission === PERMISSIONS.USER_MANAGE),
  );
}

/** 判断权限集合是否满足要求（'*' 为通配） */
export const hasPermission = (granted: string[], required: string): boolean =>
  granted.includes('*') || granted.includes(required);

/** 退租与换房按实际现金方向分别授权，零净额不需要收付权限。 */
export function settlementCashPermissions(granted: string[] = []) {
  return {
    canCollect: hasPermission(granted, PERMISSIONS.PAYMENT_COLLECT),
    canRefund: hasPermission(granted, PERMISSIONS.PAYMENT_REFUND),
  };
}
