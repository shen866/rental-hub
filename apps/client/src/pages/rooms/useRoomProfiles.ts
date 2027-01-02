import {
  leasesControllerList,
  roomsControllerList,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { allPages } from '../../lib/allPages';
import { monthlyRents } from './roomFacts';

/** 房源筛选与办理选房共用挂牌资料。缺少挂牌价时才按权限读取在租月租。 */
export function useRoomProfiles(ids: string[], enabled: boolean) {
  const { scope, can } = useScope();
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: [...scope.queryKey, id, 'inventory'],
      enabled,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        const rooms = await allPages((page, pageSize) =>
          roomsControllerList({ page, pageSize }, request),
        );
        const leases =
          can(id, 'lease:view') && rooms.some((r) => r.targetRent == null)
            ? await allPages((page, pageSize) =>
                leasesControllerList(
                  { activity: 'OCCUPIED', page, pageSize },
                  request,
                ),
              )
            : [];
        return {
          rents: monthlyRents(leases),
          rooms: new Map(rooms.map((r) => [r.id, r])),
        };
      },
    })),
  });
}
