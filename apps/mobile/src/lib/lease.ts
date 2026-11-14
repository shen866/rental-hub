import dayjs from 'dayjs';
import type { Lease } from '@rental-hub/api-client';

export type LeaseSegment =
  | 'ALL'
  | 'ACTIVE'
  | 'EXPIRING'
  | 'DRAFT'
  | 'PENDING_PAYMENT'
  | 'EXPIRED'
  | 'TERMINATING'
  | 'TERMINATED'
  | 'VOID';

type LeaseWithExpiryFlag = Lease & { hasExpired?: boolean };

export const leaseSegments: Array<{ key: LeaseSegment; label: string }> = [
  { key: 'ALL', label: '全部' },
  { key: 'ACTIVE', label: '生效中' },
  { key: 'EXPIRING', label: '即将到期' },
  { key: 'DRAFT', label: '草稿' },
  { key: 'PENDING_PAYMENT', label: '待首款' },
  { key: 'EXPIRED', label: '已到期' },
  { key: 'TERMINATING', label: '退租中' },
  { key: 'TERMINATED', label: '已终止' },
  { key: 'VOID', label: '已作废' },
];

export function isExpiringLease(lease: LeaseWithExpiryFlag) {
  return (
    lease.status === 'ACTIVE' &&
    !lease.hasExpired &&
    lease.endDate != null &&
    dayjs(lease.endDate).diff(dayjs(), 'day') <= 30
  );
}

export function hasLeaseExpired(lease: LeaseWithExpiryFlag) {
  return Boolean(lease.hasExpired);
}

export function matchesLeaseSegment(
  lease: LeaseWithExpiryFlag,
  segment: LeaseSegment,
) {
  switch (segment) {
    case 'ALL':
      return true;
    case 'ACTIVE':
      return (
        lease.status === 'ACTIVE' &&
        !lease.hasExpired &&
        !isExpiringLease(lease)
      );
    case 'EXPIRING':
      return isExpiringLease(lease);
    case 'DRAFT':
      return lease.status === 'DRAFT';
    case 'PENDING_PAYMENT':
      return lease.status === 'PENDING_PAYMENT';
    case 'EXPIRED':
      return lease.status === 'EXPIRED' || hasLeaseExpired(lease);
    case 'TERMINATING':
      return lease.status === 'TERMINATING';
    case 'TERMINATED':
      return ['TERMINATED', 'TERMINATED_EARLY', 'RENEWED'].includes(
        lease.status,
      );
    case 'VOID':
      return lease.status === 'VOID';
  }
}
