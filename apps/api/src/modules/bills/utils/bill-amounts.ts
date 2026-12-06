import { Bill, BillStatus } from '../entities/bill.entity';
import { AmountConfirmation } from '../entities/receivable.types';
import { subMoney } from '../../../common/utils/money.util';

export const isAmountConfirmed = (item: Pick<Bill, 'confirmation'>) =>
  !item.confirmation || item.confirmation === AmountConfirmation.CONFIRMED;

export const collectibleAmount = (
  bill: Pick<Bill, 'status' | 'confirmedAmount' | 'totalAmount' | 'paidAmount'>,
) => {
  if (bill.totalAmount === null || bill.totalAmount <= 0) return 0;
  return [BillStatus.UNPAID, BillStatus.PARTIAL, BillStatus.PENDING].includes(
    bill.status,
  )
    ? Math.max(
        0,
        subMoney(bill.confirmedAmount ?? bill.totalAmount, bill.paidAmount),
      )
    : 0;
};

export const recoverableAmount = (
  bill: Pick<Bill, 'status' | 'confirmedAmount' | 'totalAmount' | 'paidAmount'>,
) =>
  bill.status === BillStatus.WRITTEN_OFF
    ? Math.max(
        0,
        subMoney(
          bill.confirmedAmount ?? bill.totalAmount ?? 0,
          bill.paidAmount,
        ),
      )
    : 0;

export const refundAvailable = (
  bill: Pick<Bill, 'status' | 'totalAmount' | 'paidAmount'>,
) =>
  bill.totalAmount === null ||
  [
    BillStatus.VOID,
    BillStatus.WRITTEN_OFF,
    BillStatus.UNVERIFIED,
    BillStatus.PENDING,
  ].includes(bill.status)
    ? 0
    : Math.max(0, subMoney(bill.paidAmount, bill.totalAmount));

export const billMoneyView = (bill: Bill) => {
  const { issuance, ...details } = bill;
  return {
    ...details,
    ...(issuance === undefined
      ? {}
      : { statement: issuance?.statement ?? null }),
    collectibleAmount: collectibleAmount(bill),
    refundAvailable: refundAvailable(bill),
    recoverableAmount: recoverableAmount(bill),
  };
};
