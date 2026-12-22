import { type Expense } from '@rental-hub/api-client';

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
