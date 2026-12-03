import type {
  BillResponseDto,
  CreateBillDifferenceDtoType,
} from './generated/models';

type AdjustableBill = Pick<
  BillResponseDto,
  | 'source'
  | 'status'
  | 'category'
  | 'confirmation'
  | 'totalAmount'
  | 'amountLockedAt'
  | 'adjustmentType'
>;

export const billDifferenceOptions: {
  label: string;
  value: CreateBillDifferenceDtoType;
}[] = [
  { label: '补收', value: 'SUPPLEMENT' },
  { label: '减免', value: 'REDUCTION' },
  { label: '退款', value: 'REFUND' },
];

export const isBillAmountLocked = (bill: AdjustableBill) =>
  bill.confirmation === 'CONFIRMED';

const supportsBillAdjustment = (bill: AdjustableBill) =>
  ['INITIAL', 'PERIODIC', 'WORK_ORDER', 'EXTRA'].includes(bill.source) &&
  bill.category !== 'DEPOSIT' &&
  bill.confirmation === 'CONFIRMED' &&
  bill.totalAmount >= 0;

export const canCreateBillDifference = (bill: AdjustableBill) =>
  supportsBillAdjustment(bill) &&
  !bill.adjustmentType &&
  ['UNPAID', 'PARTIAL', 'PAID'].includes(bill.status);
