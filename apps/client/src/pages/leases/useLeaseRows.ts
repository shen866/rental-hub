import { useInfiniteQuery } from '@tanstack/react-query';
import type { WorkspaceLeasesQueryDtoView } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
/** 同一经营范围下，租约列表与办理入口复用游标分页。 */
export function useLeaseRows(
  view: WorkspaceLeasesQueryDtoView,
  keyword: string,
) {
  const { scope } = useScope();
  return useInfiniteQuery({
    queryKey: [...scope.queryKey, 'leases', view, keyword],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      (
        await scope.workspace.leases(
          {
            view,
            keyword: keyword || undefined,
            cursor: pageParam || undefined,
          },
          signal,
        )
      ).data,
    getNextPageParam: (p) => p.nextCursor,
  });
}
