import { ForbiddenException } from '@nestjs/common';
import { User } from '../../identity/entities/user.entity';
import {
  hasPermission,
  PERMISSIONS,
} from '../../identity/permissions.constants';
import { Checkout } from '../../inspections/entities/checkout.entity';

export type CheckoutAccess = {
  leaseView: boolean;
  masterLeaseView: boolean;
  leaseManage: boolean;
  masterLeaseManage: boolean;
};

export const CHECKOUT_ALL_ACCESS: CheckoutAccess = {
  leaseView: true,
  masterLeaseView: true,
  leaseManage: true,
  masterLeaseManage: true,
};

export const checkoutAccessOf = (user: User): CheckoutAccess => {
  const granted = user.role?.permissions ?? [];
  return {
    leaseView: hasPermission(granted, PERMISSIONS.LEASE_VIEW),
    masterLeaseView: hasPermission(granted, PERMISSIONS.MASTER_LEASE_VIEW),
    leaseManage: hasPermission(granted, PERMISSIONS.LEASE_MANAGE),
    masterLeaseManage: hasPermission(granted, PERMISSIONS.MASTER_LEASE_MANAGE),
  };
};

export const assertCheckoutView = (
  checkout: Checkout,
  access: CheckoutAccess,
): void => {
  if (
    (checkout.leaseId && !access.leaseView) ||
    (checkout.masterLeaseId && !access.masterLeaseView)
  ) {
    throw new ForbiddenException('缺少该验收单的查看权限');
  }
};

export const assertCheckoutManage = (
  checkout: Checkout,
  access: CheckoutAccess,
): void => {
  if (
    (checkout.leaseId && !access.leaseManage) ||
    (checkout.masterLeaseId && !access.masterLeaseManage)
  ) {
    throw new ForbiddenException('缺少该验收单的操作权限');
  }
};
