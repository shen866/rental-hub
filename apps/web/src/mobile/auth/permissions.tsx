import { ErrorBlock } from 'antd-mobile';
import type { ReactNode } from 'react';
import { useAuth } from './AuthContext';

export const PERMISSIONS = {
  apartmentView: 'apartment:view',
  apartmentManage: 'apartment:manage',
  roomView: 'room:view',
  roomManage: 'room:manage',
  leaseView: 'lease:view',
  leaseManage: 'lease:manage',
  billView: 'bill:view',
  billManage: 'bill:manage',
  billVoid: 'bill:void',
  billWriteOff: 'bill:write_off',
  contractVoid: 'contract:void',
  workOrderView: 'work_order:view',
  workOrderManage: 'work_order:manage',
  reminderView: 'reminder:view',
  depositView: 'deposit:view',
  landlordView: 'landlord:view',
  landlordManage: 'landlord:manage',
  masterLeaseView: 'master_lease:view',
  masterLeaseManage: 'master_lease:manage',
  expenseView: 'expense:view',
  expenseManage: 'expense:manage',
  ledgerView: 'ledger:view',
  investmentView: 'investment:view',
  investmentManage: 'investment:manage',
  userManage: 'user:manage',
  roleManage: 'role:manage',
  importManage: 'import:manage',
  dataExport: 'data:export',
} as const;

export function usePermission() {
  const { user } = useAuth();
  const granted = user?.role?.permissions ?? [];
  return (permission: string) =>
    granted.includes('*') || granted.includes(permission);
}

/** 要求一项或任意多项权限，未满足时展示无权限错误态。 */
export function PermissionGate({
  permission,
  children,
}: {
  permission: string | string[];
  children: ReactNode;
}) {
  const can = usePermission();
  const allowed = Array.isArray(permission)
    ? permission.some(can)
    : can(permission);
  if (!allowed)
    return (
      <div className="page">
        <ErrorBlock
          status="default"
          title="没有访问权限"
          description="请联系管理员调整角色权限"
        />
      </div>
    );
  return children;
}

export function Can({
  permission,
  children,
}: {
  permission: string;
  children: ReactNode;
}) {
  const can = usePermission();
  return can(permission) ? children : null;
}
