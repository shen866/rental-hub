import type { Bill, Lease } from '@rental-hub/api-client';
import { billStatus, leaseStatus, outstanding } from './RentalDataContext';

describe('业务展示口径', () => {
  it('待收金额以已确认费用减去已收金额计算', () => {
    expect(outstanding({ confirmedAmount: 3200, paidAmount: 1200 })).toBe(2000);
    expect(outstanding({ confirmedAmount: 1000, paidAmount: 1200 })).toBe(0);
  });

  it('生效租约在到期前 30 天显示即将到期', () => {
    const endDate = new Date(Date.now() + 10 * 86400000).toISOString();
    expect(leaseStatus({ status: 'ACTIVE', endDate } as Lease)).toBe(
      '即将到期',
    );
    expect(leaseStatus({ status: 'DRAFT', endDate: null } as Lease)).toBe(
      '草稿',
    );
  });

  it('有剩余应收且超过截止日的账单显示逾期', () => {
    const bill = {
      status: 'UNPAID',
      dueDate: '2020-01-01',
      confirmedAmount: 100,
      paidAmount: 0,
    } as Bill;
    expect(billStatus(bill)).toBe('逾期');
    expect(billStatus({ ...bill, paidAmount: 100 })).toBe('待收');
  });
});
