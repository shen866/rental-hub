import { Bill, BillStatus } from '../entities/bill.entity';
import { AmountConfirmation, BillItem } from '../entities/bill-item.entity';
import { addMoney, subMoney } from '../../../common/utils/money.util';

export const isAmountConfirmed = (item: Pick<BillItem, 'confirmation'>) =>
  !item.confirmation || item.confirmation === AmountConfirmation.CONFIRMED;

export const confirmedTotal = (items: BillItem[]) =>
  addMoney(...items.filter(isAmountConfirmed).map((item) => item.amount));

export const collectibleAmount = (
  bill: Pick<Bill, 'status' | 'confirmedAmount' | 'totalAmount' | 'paidAmount'>,
) => {
  if (bill.totalAmount <= 0) return 0;
  return [
    BillStatus.UNPAID,
    BillStatus.PARTIAL,
    BillStatus.PENDING,
    BillStatus.WRITTEN_OFF,
  ].includes(bill.status)
    ? Math.max(
        0,
        subMoney(bill.confirmedAmount ?? bill.totalAmount, bill.paidAmount),
      )
    : 0;
};

export const refundAvailable = (
  bill: Pick<Bill, 'status' | 'totalAmount' | 'paidAmount'>,
) =>
  [
    BillStatus.VOID,
    BillStatus.WRITTEN_OFF,
    BillStatus.UNVERIFIED,
    BillStatus.PENDING,
  ].includes(bill.status)
    ? 0
    : Math.max(0, subMoney(bill.paidAmount, bill.totalAmount));

export const billMoneyView = (bill: Bill) => ({
  ...bill,
  collectibleAmount: collectibleAmount(bill),
  refundAvailable: refundAvailable(bill),
  unconfirmedItems: (bill.items ?? []).filter(
    (item) => !isAmountConfirmed(item),
  ),
});
