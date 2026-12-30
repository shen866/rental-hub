import { useEffect } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';

/** 速览和工作台共享同一份逐页填充的矩阵。失败或部分结果必须停止翻页。 */
export function useRooms(enabled = true) {
  const { scope } = useScope();
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'rooms'],
    enabled,
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      (
        await scope.workspace.rooms(
          { limit: 100, cursor: pageParam || undefined },
          signal,
        )
      ).data,
    getNextPageParam: (last) => (last.partial ? undefined : last.nextCursor),
    staleTime: 30000,
  });
  const { hasNextPage, isFetching, isError, fetchNextPage } = query;
  useEffect(() => {
    if (enabled && hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [enabled, hasNextPage, isFetching, isError, fetchNextPage, query.data]);
  const pages = query.data?.pages;
  const last = pages?.at(-1);
  const rooms = isError ? [] : (pages?.flatMap((page) => page.items) ?? []);
  // 房间接口按游标顺序分页，展示楼栋时还原用户设置的组合顺序。
  const grouped = Map.groupBy(rooms, (room) => room.apartmentId);
  const byApartment = new Map<string, typeof rooms>();
  for (const { apartmentId } of scope.apartments) {
    const units = grouped.get(apartmentId);
    if (units) byApartment.set(apartmentId, units);
  }
  return {
    reload: query.refetch,
    error: query.error,
    last,
    byApartment,
    loading: query.isPending || hasNextPage,
  };
}
