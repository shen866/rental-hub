import { useMemo, useState } from 'react';
import type { LeaseListItemResponseDto as Lease } from '@rental-hub/api-client';
import { LEASE_SEGMENT_LABELS, type LeaseSegment } from '../lib/lease';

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

  const counts = useMemo(
    () =>
      Object.fromEntries(
        Object.keys(LEASE_SEGMENT_LABELS).map((status) => [
          status,
          apartmentLeases.filter((lease) => lease.status === status).length,
        ]),
      ) as Record<LeaseSegment, number>,
    [apartmentLeases],
  );

  const filtered = useMemo(() => {
    let list = apartmentLeases.filter((lease) => lease.status === segment);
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
