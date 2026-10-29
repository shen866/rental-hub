import type { Expense, ExpenseItemCategory } from '@rental-hub/api-client';
import { formatDate } from './format';

/** 应付账单的账期期间文案：取全部条目周期的最早开始 ~ 最晚结束；无条目返回 '-' */
export function expensePeriodText(expense: Expense): string {
  if (!expense.items?.length) {
    return '-';
  }
  const starts = expense.items.map((item) => item.periodStart).sort();
  const ends = expense.items.map((item) => item.periodEnd).sort();
  return `${formatDate(starts[0])} ~ ${formatDate(ends[ends.length - 1])}`;
}

/** 应付账单的条目类别（去重，保持条目顺序） */
export function expenseCategoryList(expense: Expense): ExpenseItemCategory[] {
  return [...new Set((expense.items ?? []).map((item) => item.category))];
}
