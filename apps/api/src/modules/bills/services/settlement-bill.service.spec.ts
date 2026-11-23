import { UTILITY_SUPERSEDED_BY_CHECKOUT_REASON } from '../utils/utility-confirmation';
import { BadRequestException } from '@nestjs/common';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { AmountConfirmation, BillCategory } from '../entities/receivable.types';
import { SettlementBillService } from './settlement-bill.service';

const date = new Date('2026-11-01');

/** 内存费用仓库保留每张应收的独立状态，验证组内抵扣的会计约束。 */
function fixture() {
  const bills: any[] = [];
  const repo = {
    create: jest.fn((input) => input),
    save: jest.fn((input) => {
      const bill = {
        id: `b${bills.length + 1}`,
        paidAmount: 0,
        settlementOffsetAmount: 0,
        ...input,
      };
      bills.push(bill);
      return bill;
    }),
    find: jest.fn(() => []),
    findBy: jest.fn(() => bills),
    findOne: jest.fn(({ where }) => bills.find((bill) => bill.id === where.id)),
    findOneBy: jest.fn(({ id }) => bills.find((bill) => bill.id === id)),
    findOneOrFail: jest.fn(({ where }) =>
      bills.find((bill) => bill.id === where.id),
    ),
    update: jest.fn((id, patch) =>
      Object.assign(
        bills.find((bill) => bill.id === id),
        patch,
      ),
    ),
  };
  const manager: any = { getRepository: jest.fn(() => repo), query: jest.fn() };
  const payments: any = {
    refreshBillTotals: jest.fn((id) => {
      const bill = bills.find((bill) => bill.id === id);
      bill.paidAmount = bill.settlementOffsetAmount;
      bill.status =
        bill.paidAmount === bill.totalAmount
          ? BillStatus.PAID
          : BillStatus.UNPAID;
    }),
  };
  const outbox: any = { record: jest.fn() };
  return {
    bills,
    repo,
    manager,
    payments,
    outbox,
    service: new SettlementBillService(payments, outbox),
  };
}

describe('单层退租费用', () => {
  it.each([
    [1000, -800, 200],
    [200, -1000, -800],
    [100, -100, 0],
  ])('正项 %s、负项 %s 抵扣后只剩净现金 %s', async (debit, credit, net) => {
    const f = fixture();
    const result = await f.service.createSettlementBill(
      {
        lease: { id: 'l1' } as any,
        terminateDate: date,
        items: [
          {
            name: '水费',
            category: BillCategory.UTILITY,
            amount: debit,
            periodStart: date,
            periodEnd: date,
          },
          {
            name: '应退押金',
            category: BillCategory.DEPOSIT,
            amount: credit,
            periodStart: date,
            periodEnd: date,
          },
        ],
      },
      f.manager,
    );
    expect(result).toEqual({ billIds: ['b1', 'b2'], totalAmount: net });
    expect(
      f.bills.reduce((sum, bill) => sum + bill.settlementOffsetAmount, 0),
    ).toBe(0);
    expect(
      f.bills.reduce(
        (sum, bill) => sum + bill.totalAmount - bill.paidAmount,
        0,
      ),
    ).toBe(net);
    expect(
      f.bills.filter((bill) => bill.status !== BillStatus.PAID),
    ).toHaveLength(net === 0 ? 0 : 1);
    expect(f.bills.every((bill) => !('items' in bill))).toBe(true);
    expect(f.outbox.record).toHaveBeenCalledTimes(2);
  });

  it('没有费用不创建虚构结算账单', async () => {
    const f = fixture();
    expect(
      await f.service.createSettlementBill(
        { lease: { id: 'l1' } as any, terminateDate: date, items: [] },
        f.manager,
      ),
    ).toBeNull();
    expect(f.repo.save).not.toHaveBeenCalled();
  });

  it('无现金流的组内抵扣允许作废，现金收付须先冲正', async () => {
    const f = fixture();
    f.bills.push({
      id: 'b1',
      leaseId: 'l1',
      totalAmount: 100,
      paidAmount: 100,
      settlementOffsetAmount: 100,
    });
    await f.service.voidSettlementBill('b1', f.manager);
    expect(f.repo.update).toHaveBeenCalledWith('b1', {
      status: BillStatus.VOID,
      settlementOffsetAmount: 0,
      paidAmount: 0,
    });
    Object.assign(f.bills[0], { paidAmount: 100, settlementOffsetAmount: 0 });
    await expect(f.service.voidSettlementBill('b1', f.manager)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('尾期水电替代仅修改待确认水电单，并可对称恢复', async () => {
    const f = fixture();
    f.bills.push({ id: 'water', leaseId: 'l1', totalAmount: 0 });
    expect(
      await f.service.supersedePendingUtilityBills('l1', f.manager),
    ).toEqual(['water']);
    expect(f.repo.findBy).toHaveBeenCalledWith({
      leaseId: 'l1',
      source: expect.anything(),
      category: BillCategory.UTILITY,
      status: BillStatus.PENDING,
    });
    expect(f.bills[0].confirmationReason).toBe(
      UTILITY_SUPERSEDED_BY_CHECKOUT_REASON,
    );
    await f.service.restoreSupersededUtilityBills('l1', f.manager);
    expect(f.bills[0].confirmation).toBe(AmountConfirmation.MISSING_READING);
  });

  it('押金应收只保留实收现金，减免不形成可退押金', async () => {
    const f = fixture();
    f.bills.push({
      id: 'deposit',
      status: BillStatus.PARTIAL,
      source: BillSource.INITIAL,
      totalAmount: 1000,
      paidAmount: 600,
      allocations: [{ amount: 500, discountAmount: 100 }],
    });
    await f.service.reconcileDepositBillForCheckout(
      { billId: 'deposit' } as any,
      f.manager,
    );
    expect(f.repo.update).toHaveBeenCalledWith('deposit', { totalAmount: 500 });
    expect(f.manager.getRepository).toHaveBeenCalledWith(Bill);
  });
});
