import dayjs from 'dayjs';
import { BillStatus, type Bill } from '@rental-hub/api-client';
import { billRemaining, isOverdueBill, isUnsettled, overdueDays } from './bill';

/** 按租约聚合的待收金额与逾期标记（租约列表「待收」列） */
export interface LeasePending {
  pending: number;
  hasOverdue: boolean;
  overdueDays: number;
}

export function computePendingByLease(
  bills: Bill[],
): Map<string, LeasePending> {
  const map = new Map<string, LeasePending>();
  for (const bill of bills) {
    if (!bill.leaseId) continue;
    const remaining = billRemaining(bill);
    if (remaining <= 0) continue;
    const existing = map.get(bill.leaseId) ?? {
      pending: 0,
      hasOverdue: false,
      overdueDays: 0,
    };
    existing.pending += remaining;
    if (isOverdueBill(bill)) {
      existing.hasOverdue = true;
      existing.overdueDays = Math.max(existing.overdueDays, overdueDays(bill));
    }
    map.set(bill.leaseId, existing);
  }
  return map;
}

/** 租约级未结账单分组（「一次收齐」合并收款的载体） */
export interface LeaseBillGroup {
  leaseId: string;
  roomNo: string;
  apartmentName: string;
  tenantName: string;
  /** 全部未结账单（含待抄表） */
  unsettled: Bill[];
  /** 待抄表（PENDING）账单数，本次收款不参与 */
  pendingCount: number;
  /** 全部未结合计待收 */
  totalRemaining: number;
  /** 本次可收合计（排除 PENDING） */
  collectibleRemaining: number;
  hasOverdue: boolean;
  maxOverdueDays: number;
  earliestDueDate: string | null;
}

/** 汇总单个租约的未结账单为一个分组 */
export function summarizeUnsettledBills(
  leaseId: string,
  bills: Bill[],
  meta: { roomNo: string; apartmentName: string; tenantName: string },
): LeaseBillGroup {
  const group: LeaseBillGroup = {
    leaseId,
    ...meta,
    unsettled: [],
    pendingCount: 0,
    totalRemaining: 0,
    collectibleRemaining: 0,
    hasOverdue: false,
    maxOverdueDays: 0,
    earliestDueDate: null,
  };
  for (const bill of bills) {
    if (!isUnsettled(bill)) continue;
    group.unsettled.push(bill);
    const remaining = billRemaining(bill);
    group.totalRemaining += remaining;
    if (bill.status === BillStatus.PENDING) {
      group.pendingCount += 1;
    } else {
      group.collectibleRemaining += remaining;
    }
    if (isOverdueBill(bill)) {
      group.hasOverdue = true;
      group.maxOverdueDays = Math.max(group.maxOverdueDays, overdueDays(bill));
    }
    if (
      group.earliestDueDate === null ||
      dayjs(bill.dueDate).isBefore(dayjs(group.earliestDueDate))
    ) {
      group.earliestDueDate = bill.dueDate;
    }
  }
  return group;
}

/** 按租约聚合全部未结账单分组；逾期分组置顶（按逾期天数降序），其后按最早截止日升序 */
export function groupUnsettledBillsByLease(bills: Bill[]): LeaseBillGroup[] {
  const byLease = new Map<string, Bill[]>();
  for (const bill of bills) {
    if (!isUnsettled(bill)) continue;
    const list = byLease.get(bill.leaseId) ?? [];
    list.push(bill);
    byLease.set(bill.leaseId, list);
  }
  const groups = [...byLease.entries()].map(([leaseId, leaseBills]) =>
    summarizeUnsettledBills(leaseId, leaseBills, {
      roomNo:
        leaseBills[0].lease?.room?.roomNo ?? `租约 ${leaseId.slice(0, 8)}`,
      apartmentName: leaseBills[0].lease?.room?.apartment?.name ?? '',
      tenantName: leaseBills[0].lease?.tenant?.name ?? '',
    }),
  );
  return groups.sort((a, b) => {
    if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1;
    if (a.hasOverdue && b.hasOverdue) {
      return b.maxOverdueDays - a.maxOverdueDays;
    }
    return (
      dayjs(a.earliestDueDate).valueOf() - dayjs(b.earliestDueDate).valueOf()
    );
  });
}
