import dayjs from 'dayjs';
import type { Lease } from '@rental-hub/api-client';

export type LeaseWithFlag = Lease & { hasExpired?: boolean };

export type LeaseSegment =
  'ACTIVE' | 'EXPIRING' | 'DRAFT' | 'EXPIRED' | 'TERMINATING' | 'TERMINATED';

export const LEASE_SEGMENT_LABELS: Record<LeaseSegment, string> = {
  ACTIVE: '生效中',
  EXPIRING: '即将到期',
  DRAFT: '草稿',
  EXPIRED: '已到期',
  TERMINATING: '退租中',
  TERMINATED: '已终止',
};

/** 判断租约是否即将到期（30 天内；自动续租中的不定期租约无结束日，恒不判为到期） */
export function isExpiring(record: LeaseWithFlag): boolean {
  if (record.status !== 'ACTIVE' || record.hasExpired) return false;
  if (record.endDate === null || record.endDate === undefined) return false;
  return dayjs(record.endDate).diff(dayjs(), 'day') <= 30;
}

/** 自动续租中的「不定期」租约（无固定结束日） */
export function isOpenEnded(record: LeaseWithFlag): boolean {
  return record.status === 'ACTIVE' && record.endDate === null;
}

/** 判断租约是否已到期（含 ACTIVE 但已过结束日） */
export function isExpired(record: LeaseWithFlag): boolean {
  return record.status === 'EXPIRED' || record.hasExpired;
}

/** 判断租约是否已终止/续租 */
export function isTerminated(record: LeaseWithFlag): boolean {
  return record.status === 'TERMINATED' || record.status === 'RENEWED';
}

/** 判断租约是否退租中（发起退租未结算：停止自动出账，由退租流程接管） */
export function isTerminating(record: LeaseWithFlag): boolean {
  return record.status === 'TERMINATING';
}
