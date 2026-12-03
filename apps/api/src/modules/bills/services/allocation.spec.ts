import { BillStatus } from '../entities/bill.entity';
import { allocatePayment } from './allocation';

const bill = (
  id: string,
  totalAmount: number,
  paidAmount = 0,
  status: BillStatus = BillStatus.UNPAID,
) => ({ id, totalAmount, paidAmount, status });

describe('allocatePayment', () => {
  it('实收优先填满旧账单，余款流向下一笔', () => {
    const bills = [bill('b1', 100), bill('b2', 200)];
    const { allocations, fullyPaidBillIds } = allocatePayment(bills, 250);
    expect(allocations).toEqual([
      { billId: 'b1', amount: 100 },
      { billId: 'b2', amount: 150 },
    ]);
    expect(fullyPaidBillIds).toEqual([]);
  });

  it('实收刚好覆盖首笔时不分摊到后续账单', () => {
    const bills = [bill('b1', 100), bill('b2', 200)];
    const { allocations } = allocatePayment(bills, 100);
    expect(allocations).toEqual([{ billId: 'b1', amount: 100 }]);
  });

  it('退付单（负剩余）不参与分摊', () => {
    const bills = [bill('b1', -50), bill('b2', 100)];
    const { allocations, fullyPaidBillIds } = allocatePayment(bills, 60);
    expect(allocations).toEqual([{ billId: 'b2', amount: 60 }]);
    expect(fullyPaidBillIds).toEqual([]);
  });

  it('剩余为 0 但未结清的账单记入 fullyPaidBillIds', () => {
    const bills = [
      bill('b1', 100, 100, BillStatus.UNPAID),
      bill('b2', 100, 100, BillStatus.PAID),
    ];
    const { allocations, fullyPaidBillIds } = allocatePayment(bills, 10);
    expect(allocations).toEqual([]);
    expect(fullyPaidBillIds).toEqual(['b1']);
  });

  it('处理浮点尾差：0.3 总额已付 0.1，再付 0.2 恰好结清', () => {
    const bills = [bill('b1', 0.3, 0.1)];
    const { allocations } = allocatePayment(bills, 0.2);
    expect(allocations).toEqual([{ billId: 'b1', amount: 0.2 }]);
  });

  it('无账单时全部实收进入未分配余额', () => {
    const { allocations, fullyPaidBillIds } = allocatePayment([], 100);
    expect(allocations).toEqual([]);
    expect(fullyPaidBillIds).toEqual([]);
  });
});
