import type { User } from './entities/user.entity';
/** 独立部署模式下的系统 RBAC 权限串常量 */
export const PERMISSIONS = {
  BILL_ADJUST: 'bill:adjust',
  EXPENSE_ADJUST: 'expense:adjust',
  DISBURSEMENT_PAY: 'disbursement:pay',
  DISBURSEMENT_CORRECT: 'disbursement:correct',
  METER_RECORD: 'meter:record',
  PAYMENT_COLLECT: 'payment:collect',
  PAYMENT_REFUND: 'payment:refund',
  CHECKOUT_VOID: 'checkout:void',
  WORK_ORDER_ACCEPT: 'work_order:accept',
  MASTER_LEASE_EXIT: 'master_lease:exit',
  OWNERSHIP_TRANSFER: 'ownership:transfer',
  CONTRACT_PHOTO_DELETE: 'contract_photo:delete',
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
  SETTINGS_MANAGE: 'settings:manage',
  USER_MANAGE: 'user:manage',
  ROLE_MANAGE: 'role:manage',
  IMPORT_MANAGE: 'import:manage',
  DATA_PURGE: 'data:purge',
  DATA_EXPORT: 'data:export',
  OUTBOX_REPLAY: 'outbox:replay',
} as const;

export const permissionRequirements: Record<string, string[]> = {
  'room:manage': ['room:view'],
  'apartment:manage': ['apartment:view'],
  'lease:manage': ['lease:view'],
  'contract_photo:delete': ['lease:view'],
  'contract:void': ['lease:view'],
  'checkout:void': ['lease:view'],
  'landlord:manage': ['landlord:view'],
  'master_lease:manage': ['master_lease:view'],
  'bill:manage': ['bill:view'],
  'bill:adjust': ['bill:view'],
  'bill:void': ['bill:view'],
  'bill:write_off': ['bill:view'],
  'payment:collect': ['bill:view'],
  'payment:refund': ['bill:view'],
  'meter:record': ['bill:view'],
  'meter:transition_confirm': ['bill:view', 'meter:record'],
  'expense:manage': ['expense:view'],
  'expense:adjust': ['expense:view'],
  'disbursement:pay': ['expense:view'],
  'disbursement:correct': ['expense:view'],
  'work_order:manage': ['work_order:view'],
  'work_order:accept': ['work_order:view'],
};

/** 自定义岗位可以获得的业务权限。团队授权和整库操作归系统角色。 */
const reservedPermissions = new Set<string>([
  PERMISSIONS.USER_MANAGE,
  PERMISSIONS.SETTINGS_MANAGE,
  PERMISSIONS.ROLE_MANAGE,
  PERMISSIONS.DATA_PURGE,
  PERMISSIONS.DATA_EXPORT,
  PERMISSIONS.OUTBOX_REPLAY,
  PERMISSIONS.OWNERSHIP_TRANSFER,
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
      (administrator && permission === PERMISSIONS.SETTINGS_MANAGE),
  );
}

/** 已分配岗位按各自的授权边界合并，同一权限只返回一次。 */
export function memberPermissions(
  user: Pick<User, 'role' | 'additionalRoles'>,
) {
  if (!user.role) return [];
  return [
    ...new Set(
      [user.role, ...(user.additionalRoles ?? [])].flatMap(
        effectivePermissions,
      ),
    ),
  ];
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
