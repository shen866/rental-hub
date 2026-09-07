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

export function allocatePayment(
  bills: AllocatableBill[],
  paymentAmount: number,
  discount: number,
): AllocationResult {
  const allocations: BillAllocation[] = [];
  const fullyPaidBillIds: string[] = [];
  let remainingPayment = roundMoney(paymentAmount);
  let remainingDiscount = roundMoney(discount);

  for (const bill of bills) {
    const billRemaining = subMoney(bill.totalAmount, bill.paidAmount);
    if (billRemaining <= 0) {
      if (billRemaining === 0 && bill.status !== BillStatus.PAID)
        fullyPaidBillIds.push(bill.id);
      continue;
    }
    if (remainingPayment <= 0 && remainingDiscount <= 0) continue;

    let applyAmount = 0;
    let applyDiscount = 0;
    if (remainingPayment > 0) {
      applyAmount = roundMoney(Math.min(remainingPayment, billRemaining));
      remainingPayment = subMoney(remainingPayment, applyAmount);
      const afterPayment = subMoney(billRemaining, applyAmount);
      if (remainingDiscount > 0 && afterPayment > 0) {
        applyDiscount = roundMoney(Math.min(remainingDiscount, afterPayment));
        remainingDiscount = subMoney(remainingDiscount, applyDiscount);
      }
    } else {
      applyDiscount = roundMoney(Math.min(remainingDiscount, billRemaining));
      remainingDiscount = subMoney(remainingDiscount, applyDiscount);
    }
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
      addMoney(sum, Math.max(0, subMoney(bill.totalAmount, bill.paidAmount))),
    0,
  );
