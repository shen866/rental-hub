import dayjs from 'dayjs';
import {
  BillCategory,
  BillConfirmation,
  BillSource,
  BillStatus,
  type Bill,
} from '@rental-hub/api-client';
import { createElement, type ReactNode } from 'react';
import { formatAmount } from './format';

/** 账单是否未结清（UNPAID / PENDING 待抄表）；UNVERIFIED 待核实账单不计入待收 */
export function isUnsettled(bill: Bill): boolean {
  return (
    bill.status === BillStatus.UNPAID ||
    bill.status === BillStatus.PARTIAL ||
    bill.status === BillStatus.PENDING
  );
}

/** 账单是否待核实（历史迁入、期初已收未确认的账单） */
export function isUnverifiedBill(bill: Bill): boolean {
  return bill.status === BillStatus.UNVERIFIED;
}

/** 账单是否可补录读数：PENDING 待抄表且为水电账单 */
export function isBackfillablePendingBill(bill: Bill): boolean {
  return (
    bill.status === BillStatus.PENDING && bill.category === BillCategory.UTILITY
  );
}

/** 待抄表账单的待处理原因 */
export type PendingReadingReason = 'MISSING_READING' | 'INVALID_READING';

/**
 * 待抄表账单的待处理原因：水电账单存在读数异常（本期小于上期）→ 需更正；
 * 否则缺少读数 → 需补录；非待抄表或没有水电读数问题返回 null。
 */
export function pendingReadingReason(
  bill: Pick<Bill, 'status' | 'category' | 'confirmation'>,
): PendingReadingReason | null {
  if (bill.status !== BillStatus.PENDING) return null;
  if (bill.category !== BillCategory.UTILITY) return null;
  if (bill.confirmation === BillConfirmation.INVALID_READING)
    return 'INVALID_READING';
  if (bill.confirmation === BillConfirmation.MISSING_READING)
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
    bill.status !== BillStatus.VOID &&
    bill.status !== BillStatus.WRITTEN_OFF &&
    bill.status !== BillStatus.UNVERIFIED &&
    bill.status !== BillStatus.PENDING &&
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

export { billName, billBillingPeriodName } from '@rental-hub/api-client';

/** 账单内容摘要：展示本账单的名称与金额 */
export function renderBillContent(bill: Bill): ReactNode {
  return createElement(
    'span',
    null,
    `${bill.name} ${formatAmount(bill.totalAmount)}`,
  );
}
