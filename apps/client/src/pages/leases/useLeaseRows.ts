import { useInfiniteQuery } from '@tanstack/react-query';
import type { WorkspaceLeasesQueryDtoView } from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
/** 同一公寓组合下，租约列表与办理入口复用游标分页。 */
export function useLeaseRows(
  view: WorkspaceLeasesQueryDtoView,
  keyword: string,
  apartmentId = '',
  enabled = true,
) {
  const { scope } = useScope();
  return useInfiniteQuery({
    enabled,
    queryKey: [...scope.queryKey, 'leases', view, keyword, apartmentId],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }) =>
      (
        await scope.workspace.leases(
          {
            view,
            apartmentIds: apartmentId ? [apartmentId] : undefined,
            keyword: keyword || undefined,
            cursor: pageParam || undefined,
          },
          signal,
        )
      ).data,
    getNextPageParam: (p) => p.nextCursor,
  });
}
