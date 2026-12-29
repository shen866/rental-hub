import type { Expense } from '@rental-hub/api-client';

export const status = {
  UNPAID: '待付',
  REFUND_PENDING: '待追回',
  PAID: '已付',
  VOID: '已作废',
};

export const title = (e: Expense) =>
  e.expenseCategory ||
  (e.source === 'DEPOSIT'
    ? '房东押金'
    : e.billKind === 'UTILITY'
      ? '水电应付'
      : '房东租金');

/** 正数待付，负数待追回。非现金抵扣不计入实付。 */
export const balance = (
  e: Pick<Expense, 'totalAmount' | 'paidAmount' | 'settlementOffsetAmount'>,
) =>
  Math.round((e.totalAmount - e.paidAmount - e.settlementOffsetAmount) * 100) /
  100;

export const statusTone = {
  UNPAID: 'warning',
  REFUND_PENDING: 'info',
  PAID: 'success',
  VOID: 'neutral',
} as const;

/** 已结清的单据展示实际付款，作废单保留原金额供核对。 */
export function expenseAmount(
  e: Pick<
    Expense,
    'status' | 'totalAmount' | 'paidAmount' | 'settlementOffsetAmount'
  >,
) {
  if (e.status === 'VOID') return { label: '原应付', amount: e.totalAmount };
  if (e.status === 'PAID') return { label: '实付金额', amount: e.paidAmount };
  const open = balance(e);
  return { label: open < 0 ? '待追回' : '剩余应付', amount: Math.abs(open) };
}

const millisecondsPerDay = 86_400_000;

/** 按上海日历日比较。待追回、已付和已作废不再催付。 */
export function expenseDeadline(
  e: Pick<Expense, 'status' | 'dueDate'>,
  day: string,
) {
  const date = e.dueDate.slice(0, 10);
  const overdue =
    e.status === 'UNPAID'
      ? (Date.parse(day) - Date.parse(date)) / millisecondsPerDay
      : -1;
  if (overdue > 0) return date + ' · 已逾期 ' + overdue + ' 天';
  if (overdue === 0) return date + ' · 今日到期';
  return date + ' 到期';
}
