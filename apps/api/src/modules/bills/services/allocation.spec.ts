import { BillStatus } from '../entities/bill.entity';
import { allocatePayment, sumTotalRemaining } from './allocation';

const bill = (
  id: string,
  totalAmount: number,
  paidAmount = 0,
  status: BillStatus = BillStatus.UNPAID,
) => ({ id, totalAmount, paidAmount, status });

describe('allocatePayment', () => {
  it('实收优先填满旧账单，余款流向下一笔', () => {
    const bills = [bill('b1', 100), bill('b2', 200)];
    const { allocations, fullyPaidBillIds } = allocatePayment(bills, 250, 0);
    expect(allocations).toEqual([
      { billId: 'b1', amount: 100, discount: 0 },
      { billId: 'b2', amount: 150, discount: 0 },
    ]);
    expect(fullyPaidBillIds).toEqual([]);
  });

  it('实收刚好覆盖首笔时不分摊到后续账单', () => {
    const bills = [bill('b1', 100), bill('b2', 200)];
    const { allocations } = allocatePayment(bills, 100, 0);
    expect(allocations).toEqual([{ billId: 'b1', amount: 100, discount: 0 }]);
  });

  it('减免只补实收后的尾差', () => {
    const bills = [bill('b1', 100)];
    const { allocations } = allocatePayment(bills, 95, 5);
    expect(allocations).toEqual([{ billId: 'b1', amount: 95, discount: 5 }]);
  });

  it('实收填满账单后减免流向下一笔账单', () => {
    const bills = [bill('b1', 100), bill('b2', 100)];
    const { allocations } = allocatePayment(bills, 100, 10);
    expect(allocations).toEqual([
      { billId: 'b1', amount: 100, discount: 0 },
      { billId: 'b2', amount: 0, discount: 10 },
    ]);
  });

  it('退付单（负剩余）不参与分摊', () => {
    const bills = [bill('b1', -50), bill('b2', 100)];
    const { allocations, fullyPaidBillIds } = allocatePayment(bills, 60, 0);
    expect(allocations).toEqual([{ billId: 'b2', amount: 60, discount: 0 }]);
    expect(fullyPaidBillIds).toEqual([]);
  });

  it('剩余为 0 但未结清的账单记入 fullyPaidBillIds', () => {
    const bills = [
      bill('b1', 100, 100, BillStatus.UNPAID),
      bill('b2', 100, 100, BillStatus.PAID),
    ];
    const { allocations, fullyPaidBillIds } = allocatePayment(bills, 10, 0);
    expect(allocations).toEqual([]);
    expect(fullyPaidBillIds).toEqual(['b1']);
  });

  it('处理浮点尾差：0.3 总额已付 0.1，再付 0.2 恰好结清', () => {
    const bills = [bill('b1', 0.3, 0.1)];
    const { allocations } = allocatePayment(bills, 0.2, 0);
    expect(allocations).toEqual([{ billId: 'b1', amount: 0.2, discount: 0 }]);
  });

  it('多付时先完成减免核销，剩余实收进入未分配余额', () => {
    const bills = [bill('b1', 100)];
    const result = allocatePayment(bills, 120, 10);
    expect(result.allocations).toEqual([
      { billId: 'b1', amount: 90, discount: 10 },
    ]);
    expect(result.remainingPayment).toBe(30);
    expect(result.remainingDiscount).toBe(0);
  });

  it('无账单时全部实收进入未分配余额', () => {
    const { allocations, fullyPaidBillIds } = allocatePayment([], 100, 0);
    expect(allocations).toEqual([]);
    expect(fullyPaidBillIds).toEqual([]);
  });
});

describe('sumTotalRemaining', () => {
  it('汇总各账单剩余应收，退付单负剩余不计入', () => {
    const bills = [bill('b1', 100, 40), bill('b2', -50), bill('b3', 0.3, 0.1)];
    expect(sumTotalRemaining(bills)).toBe(60.2);
  });
});
