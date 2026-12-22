import {
  leasesControllerList,
  meterReadingsControllerListTasks,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { allPages } from '../../lib/allPages';

/** 仅加载当前授权公寓的待抄任务，同房间的不同月份各自可选。 */
export function useMeterCandidates() {
  const { scope, can, label, refresh } = useScope();
  const queries = useQueries({
    queries: scope.apartments
      .filter((a) => can(a.apartmentId, 'bill:view'))
      .map(({ apartmentId: id, name }) => ({
        queryKey: [...scope.queryKey, id, 'meterCandidates'],
        queryFn: async () => {
          const { request } = await scope.enter(id);
          const rows = await allPages((page, pageSize) =>
            meterReadingsControllerListTasks(
              { page, pageSize, upcomingDays: 30 },
              request,
            ),
          );
          const leases =
            rows.length && can(id, 'lease:view')
              ? await allPages((page, pageSize) =>
                  leasesControllerList(
                    { page, pageSize, activity: 'OCCUPIED' },
                    request,
                  ),
                )
              : [];
          const names = new Map(leases.map((l) => [l.id, l.tenant?.name]));
          const counts = new Map<string, number>();
          for (const t of rows)
            counts.set(t.roomId, (counts.get(t.roomId) ?? 0) + 1);
          return rows.map((task) => ({
            task,
            id: id + ':' + task.taskId,
            apartmentId: id,
            apartment: label(id, name),
            no: task.roomNo,
            person: names.get(task.leaseId),
            disabled: !can(id, 'meter:record'),
            hint: !can(id, 'meter:record')
              ? '只读'
              : (counts.get(task.roomId) ?? 0) > 1
                ? task.month
                : {
                    MISSING_INITIAL: '缺底数',
                    OVERDUE: '逾期',
                    INVALID: '异常',
                    PENDING: '',
                    READ: '已抄',
                  }[task.readingStatus],
            floor: String(task.floor ?? '未分层'),
          }));
        },
      })),
  });
  const items = queries.flatMap((q) => q.data ?? []);
  return {
    items,
    loading: queries.some((q) => q.isPending),
    failed: queries.some((q) => q.error),
    refresh,
  };
}
