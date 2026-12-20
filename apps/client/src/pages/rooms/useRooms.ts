import { useEffect } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';

/** 速览和工作台共享同一份逐页填充的矩阵。失败或部分结果必须停止翻页。 */
export function useRooms() {
  const { scope } = useScope();
  const query = useInfiniteQuery({
    queryKey: [...scope.queryKey, 'rooms'],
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
    if (hasNextPage && !isFetching && !isError) void fetchNextPage();
  }, [hasNextPage, isFetching, isError, fetchNextPage, query.data]);
  const pages = query.data?.pages;
  const last = pages?.at(-1);
  const rooms = isError ? [] : (pages?.flatMap((page) => page.items) ?? []);
  return {
    reload: query.refetch,
    error: query.error,
    last,
    byApartment: Map.groupBy(rooms, (room) => room.apartmentId),
    loading: query.isPending || hasNextPage,
  };
}
