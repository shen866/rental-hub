import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  healthControllerLiveness,
  healthControllerReadiness,
  platformControllerOperations,
  getPlatformControllerBillingFailuresQueryKey,
  type HealthStatus,
  type OperationsDto,
  type TaskResultDto,
} from '@rental-hub/api-client';

export const refreshSeconds = 30;
const timeoutMs = 8000;
const polling = {
  refetchInterval: refreshSeconds * 1000,
  retry: false,
  gcTime: 0,
  networkMode: 'always',
} as const;

function request(signal: AbortSignal): RequestInit {
  return {
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
    cache: 'no-store',
  };
}

export class InvalidProbe extends Error {}

/** 分开采集。失败时保留上次成功时间，不把缓存值当成本次结果。 */
function useProbe(
  name: 'live' | 'ready',
  check: typeof healthControllerLiveness,
  enabled: boolean,
) {
  return useQuery<HealthStatus>({
    ...polling,
    enabled,
    queryKey: ['operations', name],
    queryFn: async ({ signal }) => {
      const { data } = await check(request(signal));
      if (
        data?.status !== 'ok' ||
        !validTime(data.timestamp) ||
        !Number.isFinite(data.uptime) ||
        data.uptime < 0
      )
        throw new InvalidProbe();
      return data;
    },
  });
}

function forbidden(error: unknown) {
  return error instanceof ApiError && error.status === 403;
}

function validTime(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
function validResult(task: TaskResultDto, restore = false) {
  switch (task?.result) {
    case 'missing':
    case 'unavailable':
      return task.completedAt === undefined;
    case 'success':
    case 'failure':
      return validTime(task.completedAt);
    case 'difference':
      return restore && validTime(task.completedAt);
    default:
      return false;
  }
}
export function useOperations(includeRecords = true) {
  const client = useQueryClient();
  const records = useQuery<OperationsDto>({
    ...polling,
    enabled: includeRecords,
    queryKey: ['operations', 'records'],
    refetchInterval: (query) =>
      forbidden(query.state.error) ? false : polling.refetchInterval,
    queryFn: async ({ signal }) => {
      const { data } = await platformControllerOperations(request(signal));
      if (
        !validTime(data?.collectedAt) ||
        (data.version !== undefined && typeof data.version !== 'string') ||
        !validResult(data.backup) ||
        !validResult(data.release) ||
        !validResult(data.restore, true)
      )
        throw new Error('无有效记录');
      return data;
    },
  });
  const denied = forbidden(records.error);
  const live = useProbe(
    'live',
    healthControllerLiveness,
    includeRecords && !denied,
  );
  const ready = useProbe('ready', healthControllerReadiness, !denied);
  const queries = includeRecords ? [live, ready, records] : [ready];
  return {
    live,
    ready,
    records,
    denied,
    busy: queries.some((q) => q.isFetching),
    refresh: () => {
      if (includeRecords && !denied)
        void client.invalidateQueries({
          queryKey: getPlatformControllerBillingFailuresQueryKey(),
        });
      for (const query of queries) void query.refetch();
    },
  };
}
