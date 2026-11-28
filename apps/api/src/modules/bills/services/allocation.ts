import {
  addMoney,
  roundMoney,
  subMoney,
} from '../../../common/utils/money.util';
import { Bill, BillStatus } from '../entities/bill.entity';

export type BillAllocation = {
  billId: string;
  amount: number;
  discount: number;
};

export type AllocationResult = {
  allocations: BillAllocation[];
  fullyPaidBillIds: string[];
  remainingPayment: number;
  remainingDiscount: number;
};

export type AllocatableBill = Pick<
  Bill,
  'id' | 'totalAmount' | 'paidAmount' | 'status'
>;

/** 把一笔收款（+减免）按账单顺序分摊：实收优先填满旧账单，减免只补实收后的尾差。负剩余账单（结算退付单）不参与收款分摊，由「登记退付」单独办理。 */
export function allocatePayment(
  bills: AllocatableBill[],
  paymentAmount: number,
  discount: number,
): AllocationResult {
  const allocations: BillAllocation[] = [];
  const fullyPaidBillIds: string[] = [];
  let remainingPayment = roundMoney(paymentAmount);
  let remainingDiscount = roundMoney(discount);
  const settlesAllBills =
    addMoney(remainingPayment, remainingDiscount) >= sumTotalRemaining(bills);

  for (const bill of bills) {
    if (bill.totalAmount === null) continue;
    const billRemaining = subMoney(bill.totalAmount, bill.paidAmount);
    if (billRemaining <= 0) {
      if (billRemaining === 0 && bill.status !== BillStatus.PAID)
        fullyPaidBillIds.push(bill.id);
      continue;
    }
    if (remainingPayment <= 0 && remainingDiscount <= 0) continue;

    const settlesBill =
      settlesAllBills &&
      addMoney(remainingPayment, remainingDiscount) >= billRemaining;
    const reservedDiscount = settlesBill
      ? roundMoney(Math.min(remainingDiscount, billRemaining))
      : 0;
    const applyAmount = roundMoney(
      Math.min(remainingPayment, billRemaining - reservedDiscount),
    );
    remainingPayment = subMoney(remainingPayment, applyAmount);
    const afterPayment = subMoney(billRemaining, applyAmount);
    const applyDiscount = roundMoney(Math.min(remainingDiscount, afterPayment));
    remainingDiscount = subMoney(remainingDiscount, applyDiscount);
    if (applyAmount > 0 || applyDiscount > 0) {
      allocations.push({
        billId: bill.id,
        amount: applyAmount,
        discount: applyDiscount,
      });
    }
  }

  return {
    allocations,
    fullyPaidBillIds,
    remainingPayment,
    remainingDiscount,
  };
}

export const sumTotalRemaining = (bills: AllocatableBill[]): number =>
  bills.reduce(
    (sum, bill) =>
      bill.totalAmount === null
        ? sum
        : addMoney(
            sum,
            Math.max(0, subMoney(bill.totalAmount, bill.paidAmount)),
          ),
    0,
  );
