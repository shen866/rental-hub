import {
  billsControllerFailures,
  bookingsControllerList,
  meterReadingsControllerListTasks,
  workOrdersControllerList,
} from '@rental-hub/api-client';
import { useVisits } from '../leases/useVisits';
import { useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { allPages } from '../../lib/allPages';

/** 各栋只请求已授权的任务。待抄按房间去重，带看剔除已关闭记录。 */
export function useTaskCounts() {
  const { scope, can } = useScope();
  const visits = useVisits();
  const failures = useQueries({
    queries: scope.apartments
      .filter(({ apartmentId }) => can(apartmentId, 'bill:view'))
      .map(({ apartmentId: id }) => ({
        queryKey: [...scope.queryKey, id, 'billFailures'],
        queryFn: async ({ signal }: { signal: AbortSignal }) => {
          const { request } = await scope.enter(id);
          return (await billsControllerFailures({ ...request, signal })).data;
        },
      })),
  });
  const results = useQueries({
    queries: scope.apartments.map(({ apartmentId: id }) => ({
      queryKey: [...scope.queryKey, id, 'task-counts'],
      staleTime: 30000,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const r = { ...(await scope.enter(id)).request, signal };
        const bill = can(id, 'bill:view'),
          lease = can(id, 'lease:view');
        const [meters, orders, bookings] = await Promise.all([
          bill
            ? allPages((page, pageSize) =>
                meterReadingsControllerListTasks(
                  { page, pageSize, reminderWindow: 'apartment' },
                  r,
                ),
              )
            : undefined,
          can(id, 'work_order:view')
            ? workOrdersControllerList({ scope: 'OPEN', pageSize: 1 }, r)
            : undefined,
          lease || can(id, 'lease:manage')
            ? bookingsControllerList({ status: 'OPEN', pageSize: 1 }, r)
            : undefined,
        ]);
        const rooms = meters
          ? new Set(meters.map((t) => t.roomId)).size
          : undefined;
        return {
          meters: rooms,
          recordable: can(id, 'meter:record') ? rooms : undefined,

          orders: orders?.data.total,
          bookings: bookings?.data.total,
        };
      },
    })),
  });
  function count(
    key: 'meters' | 'recordable' | 'visits' | 'orders' | 'bookings',
  ) {
    if (key === 'visits')
      return visits.data?.access
        ? visits.data.items.filter((v) => !v.closedAt).length
        : undefined;
    const values = results.map((result) => result.data?.[key]);
    if (
      results.some((r) => r.error || !r.data) ||
      !values.some((n) => n != null)
    )
      return undefined;
    return values.reduce<number>((total, n) => total + (n ?? 0), 0);
  }
  return {
    count,
    countsPending:
      results.some((r) => r.isPending) && !results.some((r) => r.isError),
    failureCount: failures.reduce((sum, r) => sum + (r.data?.length ?? 0), 0),
    incompleteFailures: failures.some((r) => r.isPending || r.isError),
    failed:
      visits.isError ||
      results.some((r) => r.isError) ||
      failures.some((r) => r.isError),
  };
}
