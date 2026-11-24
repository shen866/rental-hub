import dayjs from 'dayjs';
import type { LeaseListItemResponseDto } from '@rental-hub/api-client';

export type LeaseSegment =
  'HANDED_OVER' | 'ACTIVE' | 'PENDING_CHECKOUT' | 'TERMINATED' | 'RENEWING';
export const LEASE_SEGMENT_LABELS: Record<LeaseSegment, string> = {
  ACTIVE: '已生效',
  PENDING_CHECKOUT: '到期未退房',
  HANDED_OVER: '已交割',
  TERMINATED: '已解约',
  RENEWING: '续约中',
};

/** 固定租期剩余 0–30 天时显示到期提示，合同状态仍为已生效。 */
export function isExpiring(lease: LeaseListItemResponseDto) {
  if (lease.status !== 'ACTIVE' || !lease.endDate) return false;
  const days = dayjs(lease.endDate).diff(dayjs(), 'day');
  return days >= 0 && days <= 30;
}
