import type { Expense } from '@rental-hub/api-client';
import { formatDate } from '../../lib/format';

/** 应付账单的计费区间文案：取全部条目周期的最早开始 ~ 最晚结束；无条目返回 '-' */
export function expensePeriodText(expense: Expense): string {
  if (!expense.items?.length) {
    return '-';
  }
  const starts = expense.items.map((item) => item.periodStart).sort();
  const ends = expense.items.map((item) => item.periodEnd).sort();
  return `${formatDate(starts[0])} ~ ${formatDate(ends[ends.length - 1])}`;
}
