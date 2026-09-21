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

/** 租约列表筛选：公寓 + 分段状态 + 关键词，客户端过滤与计数 */
export function useLeaseFilters(leases: Lease[]) {
  const [segment, setSegmentState] = useState<LeaseSegment>('ACTIVE');
  const [keyword, setKeywordState] = useState('');
  const [apartmentId, setApartmentIdState] = useState<string>();
  const [page, setPage] = useState(1);

  const setSegment = (next: LeaseSegment) => {
    setSegmentState(next);
    setPage(1);
  };
  const setKeyword = (kw: string) => {
    setKeywordState(kw);
    setPage(1);
  };
  const setApartmentId = (next?: string) => {
    setApartmentIdState(next);
    setPage(1);
  };

  // 公寓过滤先行，分段计数与列表均基于所选公寓范围
  const apartmentLeases = useMemo(
    () =>
      apartmentId
        ? leases.filter((l) => l.room?.apartmentId === apartmentId)
        : leases,
    [leases, apartmentId],
  );

  const counts = useMemo(() => {
    return {
      ACTIVE: apartmentLeases.filter(
        (l) =>
          l.status === 'ACTIVE' &&
          !isExpiring(l) &&
          !(l as LeaseWithFlag).hasExpired,
      ).length,
      EXPIRING: apartmentLeases.filter(isExpiring).length,
      DRAFT: apartmentLeases.filter((l) => l.status === 'DRAFT').length,
      EXPIRED: apartmentLeases.filter(isExpired).length,
      TERMINATING: apartmentLeases.filter(isTerminating).length,
      TERMINATED: apartmentLeases.filter(isTerminated).length,
    };
  }, [apartmentLeases]);

  const filtered = useMemo(() => {
    let list = apartmentLeases;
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
  }, [apartmentLeases, segment, keyword]);

  return {
    segment,
    keyword,
    apartmentId,
    page,
    counts,
    filtered,
    setSegment,
    setKeyword,
    setApartmentId,
    setPage,
  };
}
