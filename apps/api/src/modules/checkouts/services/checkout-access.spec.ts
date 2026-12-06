import { ForbiddenException } from '@nestjs/common';
import { Checkout } from '../../inspections/entities/checkout.entity';
import {
  assertCheckoutManage,
  assertCheckoutView,
  CHECKOUT_ALL_ACCESS,
  CheckoutAccess,
} from './checkout-access';

const access = (overrides: Partial<CheckoutAccess>): CheckoutAccess => ({
  ...CHECKOUT_ALL_ACCESS,
  ...overrides,
});

describe('checkout 双侧资源权限', () => {
  it('只有租客权限时拒绝查看房东验收单', () => {
    expect(() =>
      assertCheckoutView(
        { masterLeaseId: 'ml1' } as Checkout,
        access({ masterLeaseView: false }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('只有房东权限时拒绝作废租客验收单', () => {
    expect(() =>
      assertCheckoutManage(
        { leaseId: 'l1' } as Checkout,
        access({ leaseManage: false }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('对应侧权限允许查看和作废', () => {
    const checkout = { leaseId: 'l1' } as Checkout;
    expect(() =>
      assertCheckoutView(checkout, CHECKOUT_ALL_ACCESS),
    ).not.toThrow();
    expect(() =>
      assertCheckoutManage(checkout, CHECKOUT_ALL_ACCESS),
    ).not.toThrow();
  });
});
