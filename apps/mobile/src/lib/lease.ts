export type LeaseSegment =
  | 'HANDED_OVER'
  | 'ALL'
  | 'ACTIVE'
  | 'PENDING_CHECKOUT'
  | 'TERMINATED'
  | 'RENEWING';

export const leaseSegments: Array<{ key: LeaseSegment; label: string }> = [
  { key: 'ALL', label: '全部' },
  { key: 'ACTIVE', label: '已生效' },
  { key: 'PENDING_CHECKOUT', label: '到期未退房' },
  { key: 'HANDED_OVER', label: '已交割' },
  { key: 'TERMINATED', label: '已解约' },
  { key: 'RENEWING', label: '续约中' },
];

export function matchesLeaseSegment(
  lease: { status: string },
  segment: LeaseSegment,
) {
  return segment === 'ALL' || lease.status === segment;
}

/** 原约和后续固定期的最晚承诺日，用于退租责任预览。 */
export function leaseLiabilityEndDate(lease: {
  endDate?: string | null;
  originalEndDate?: string | null;
  signedEndDate?: string | null;
}) {
  return [lease.endDate, lease.originalEndDate, lease.signedEndDate]
    .filter((date): date is string => date != null)
    .map((date) => date.slice(0, 10))
    .sort()
    .at(-1);
}
