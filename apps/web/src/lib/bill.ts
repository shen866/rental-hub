import dayjs from 'dayjs';
import {
  BillItemCategory,
  BillStatus,
  type Bill,
} from '@rental-hub/api-client';
import { createElement, type ReactNode } from 'react';
import { BILL_CATEGORY, BILL_SOURCE, enumLabel } from '../constants/enums';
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

/** 账单逾期天数（未逾期为负数）；无截止日时返回 0 */
export function overdueDays(bill: Bill): number {
  if (!bill.dueDate) return 0;
  return dayjs().diff(dayjs(bill.dueDate), 'day');
}

/** 押金账单的押金条目名称（房间押金 / 钥匙押金）；非押金账单返回 undefined */
export function depositBillName(bill: Pick<Bill, 'items'>): string | undefined {
  return (bill.items ?? []).find(
    (item) => item.category === BillItemCategory.DEPOSIT,
  )?.name;
}

/** 账单内容摘要：按 category 聚合展示，无条目时回退到 source 标签 */
export function renderBillContent(bill: Bill): ReactNode {
  const items = bill.items ?? [];
  if (!items.length) return enumLabel(BILL_SOURCE, bill.source);
  const byCat = new Map<string, number>();
  for (const item of items) {
    byCat.set(item.category, (byCat.get(item.category) ?? 0) + item.amount);
  }
  const order = ['RENT', 'FEE', 'UTILITY', 'DEPOSIT', 'OTHER'];
  const parts = [...byCat.entries()]
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([cat, amt]) => {
      const label =
        cat === BillItemCategory.DEPOSIT
          ? (depositBillName(bill) ?? enumLabel(BILL_CATEGORY, cat))
          : enumLabel(BILL_CATEGORY, cat);
      return `${label} ${formatAmount(amt)}`;
    });
  return createElement('span', null, parts.join(' ＋ '));
}
