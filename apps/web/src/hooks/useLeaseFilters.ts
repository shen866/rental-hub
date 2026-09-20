import { useMemo, useState } from 'react';
import type { Lease } from '@rental-hub/api-client';
import {
  isExpired,
  isExpiring,
  isTerminated,
  isTerminating,
  type LeaseSegment,
  type LeaseWithFlag,
} from '../lib/lease';

/** 租约列表筛选：分段状态 + 关键词，客户端过滤与计数 */
export function useLeaseFilters(leases: Lease[]) {
  const [segment, setSegmentState] = useState<LeaseSegment>('ACTIVE');
  const [keyword, setKeywordState] = useState('');
  const [page, setPage] = useState(1);

  const setSegment = (next: LeaseSegment) => {
    setSegmentState(next);
    setPage(1);
  };
  const setKeyword = (kw: string) => {
    setKeywordState(kw);
    setPage(1);
  };

  const counts = useMemo(() => {
    return {
      ACTIVE: leases.filter(
        (l) =>
          l.status === 'ACTIVE' &&
          !isExpiring(l) &&
          !(l as LeaseWithFlag).hasExpired,
      ).length,
      EXPIRING: leases.filter(isExpiring).length,
      DRAFT: leases.filter((l) => l.status === 'DRAFT').length,
      EXPIRED: leases.filter(isExpired).length,
      TERMINATING: leases.filter(isTerminating).length,
      TERMINATED: leases.filter(isTerminated).length,
    };
  }, [leases]);

  const filtered = useMemo(() => {
    let list = leases;
    switch (segment) {
      case 'ACTIVE':
        list = list.filter(
          (l) =>
            l.status === 'ACTIVE' &&
            !isExpiring(l) &&
            !(l as LeaseWithFlag).hasExpired,
        );
        break;
      case 'EXPIRING':
        list = list.filter(isExpiring);
        break;
      case 'DRAFT':
        list = list.filter((l) => l.status === 'DRAFT');
        break;
      case 'EXPIRED':
        list = list.filter(isExpired);
        break;
      case 'TERMINATING':
        list = list.filter(isTerminating);
        break;
      case 'TERMINATED':
        list = list.filter(isTerminated);
        break;
    }
    if (keyword.trim()) {
      const kw = keyword.trim();
      list = list.filter(
        (l) =>
          (l.room?.roomNo ?? '').includes(kw) ||
          (l.room?.apartment?.name ?? '').includes(kw) ||
          (l.tenant?.name ?? '').includes(kw),
      );
    }
    return list;
  }, [leases, segment, keyword]);

  return {
    segment,
    keyword,
    page,
    counts,
    filtered,
    setSegment,
    setKeyword,
    setPage,
  };
}
