import { roundMoney, subMoney } from '../../../common/utils/money.util';
import { Bill, BillStatus } from '../entities/bill.entity';

/** 按指定顺序分摊实收，未分配的现金留作预付款。 */
export function allocatePayment(
  bills: Pick<Bill, 'id' | 'totalAmount' | 'paidAmount' | 'status'>[],
  paymentAmount: number,
) {
  const allocations: { billId: string; amount: number }[] = [];
  const fullyPaidBillIds: string[] = [];
  let remainingPayment = roundMoney(paymentAmount);
  for (const bill of bills) {
    if (bill.totalAmount === null) continue;
    const balance = subMoney(bill.totalAmount, bill.paidAmount);
    if (balance === 0 && bill.status !== BillStatus.PAID)
      fullyPaidBillIds.push(bill.id);
    if (balance <= 0 || remainingPayment <= 0) continue;
    const amount = Math.min(remainingPayment, balance);
    allocations.push({ billId: bill.id, amount });
    remainingPayment = subMoney(remainingPayment, amount);
  }
  return { allocations, fullyPaidBillIds, remainingPayment };
}
