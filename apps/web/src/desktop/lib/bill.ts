import dayjs from 'dayjs';
import {
  BillItemCategory,
  BillItemConfirmation,
  BillSource,
  BillStatus,
  receivableItemClassification,
  type Bill,
} from '@rental-hub/api-client';
import { createElement, type ReactNode } from 'react';
import { BILL_SOURCE, enumLabel } from '../constants/enums';
import { formatAmount } from './format';

/** 账单是否未结清（UNPAID / PENDING 待抄表）；UNVERIFIED 待核实账单不计入待收 */
export function isUnsettled(bill: Bill): boolean {
  return (
    bill.status === BillStatus.UNPAID || bill.status === BillStatus.PENDING
  );
}

/** 账单是否待核实（历史迁入、期初已收未确认的账单） */
export function isUnverifiedBill(bill: Bill): boolean {
  return bill.status === BillStatus.UNVERIFIED;
}

/** 账单是否可补录读数：PENDING 待抄表且含水电条目（补录需要按水电条目的计费区间写读数） */
export function isBackfillablePendingBill(bill: Bill): boolean {
  return (
    bill.status === BillStatus.PENDING &&
    (bill.items ?? []).some(
      (item) => item.category === BillItemCategory.UTILITY,
    )
  );
}

/** 待抄表账单的待处理原因 */
export type PendingReadingReason = 'MISSING_READING' | 'INVALID_READING';

/**
 * 待抄表账单的待处理原因：水电条目中存在读数异常（本期小于上期）→ 需更正；
 * 否则存在缺读数条目 → 需补录；非待抄表或无水电站问题返回 null。
 */
export function pendingReadingReason(
  bill: Pick<Bill, 'status' | 'items'>,
): PendingReadingReason | null {
  if (bill.status !== BillStatus.PENDING) return null;
  const utility = (bill.items ?? []).filter(
    (item) => item.category === BillItemCategory.UTILITY,
  );
  if (
    utility.some(
      (item) => item.confirmation === BillItemConfirmation.INVALID_READING,
    )
  )
    return 'INVALID_READING';
  if (
    utility.some(
      (item) => item.confirmation === BillItemConfirmation.MISSING_READING,
    )
  )
    return 'MISSING_READING';
  return null;
}

/** 账单是否逾期（派生：截止日已过且未结清）；无截止日的账单不参与逾期判断 */
export function isOverdueBill(bill: Bill): boolean {
  if (!bill.dueDate) return false;
  return (
    isUnsettled(bill) &&
    billRemaining(bill) > 0 &&
    dayjs(bill.dueDate).isBefore(dayjs(), 'day')
  );
}

/** 账单剩余待收（负值表示净退付） */
export function billRemaining(bill: Bill): number {
  return (bill.confirmedAmount ?? bill.totalAmount) - bill.paidAmount;
}

/**
 * 账单是否待退付：剩余待收为负（退租结算负净额单，或普通账单超收），
 * 此时应「登记退付」而非收款
 */
export function isRefundDueBill(bill: Bill): boolean {
  return (
    (bill.source === BillSource.SETTLEMENT ||
      bill.source === BillSource.EXTRA ||
      bill.status === BillStatus.REFUND_PENDING) &&
    billRemaining(bill) < 0
  );
}

/** 账单逾期天数（未逾期为负数）；无截止日时返回 0 */
export function overdueDays(bill: Bill): number {
  if (!bill.dueDate) return 0;
  return dayjs().diff(dayjs(bill.dueDate), 'day');
}

export { receivableName as billName } from '@rental-hub/api-client';

/**
 * 首期/周期账单的费用账期文案：取租金条目的费用区间（跨月显示「YYYY-MM~YYYY-MM」），
 * 缺失回退出账日期所在月；其他来源无账期概念返回 null。
 */
export function billPeriodLabel(
  bill: Pick<Bill, 'source' | 'billingDate' | 'items'>,
): string | null {
  if (bill.source !== BillSource.INITIAL && bill.source !== BillSource.PERIODIC)
    return null;
  const rent = (bill.items ?? []).find(
    (item) => item.category === BillItemCategory.RENT,
  );
  const start = rent?.periodStart
    ? dayjs(rent.periodStart)
    : dayjs(bill.billingDate);
  const end = rent?.periodEnd ? dayjs(rent.periodEnd) : start;
  const startMonth = start.format('YYYY-MM');
  const endMonth = end.format('YYYY-MM');
  return startMonth === endMonth ? startMonth : `${startMonth}~${endMonth}`;
}

/** 账单内容摘要：按 category 聚合展示（押金合并口径下多笔押金条目聚合为「押金」），无条目时回退到 source 标签 */
export function renderBillContent(bill: Bill): ReactNode {
  const items = bill.items ?? [];
  if (!items.length) return enumLabel(BILL_SOURCE, bill.source);
  const order = ['RENT', 'FEE', 'UTILITY', 'DEPOSIT', 'REPAIR', 'OTHER'];
  const sorted = [...items].sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category),
  );
  const totals = new Map<string, number>();
  for (const item of sorted) {
    const label = receivableItemClassification(item, bill.source);
    totals.set(label, (totals.get(label) ?? 0) + item.amount);
  }
  const parts = [...totals].map(
    ([label, amount]) => `${label} ${formatAmount(amount)}`,
  );
  return createElement('span', null, parts.join(' ＋ '));
}
