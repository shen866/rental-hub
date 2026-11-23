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
  Boolean(bill.amountLockedAt || bill.adjustmentType || bill.status === 'PAID');

const supportsBillAdjustment = (bill: AdjustableBill) =>
  ['INITIAL', 'PERIODIC', 'WORK_ORDER', 'EXTRA'].includes(bill.source) &&
  bill.category !== 'DEPOSIT' &&
  bill.confirmation === 'CONFIRMED' &&
  bill.totalAmount >= 0;

export const canAdjustBillAmount = (bill: AdjustableBill) =>
  supportsBillAdjustment(bill) &&
  !isBillAmountLocked(bill) &&
  !['VOID', 'WRITTEN_OFF', 'UNVERIFIED'].includes(bill.status);

export const canCreateBillDifference = (bill: AdjustableBill) =>
  supportsBillAdjustment(bill) && bill.status === 'PAID';
