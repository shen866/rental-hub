import { useQueries } from '@tanstack/react-query';

type ListParams = { page?: number; pageSize?: number };
type ListResponse = { data: { total: number } };

/** 用各状态的最小分页请求读取服务端总数，避免为页签统计加载完整列表。 */
export default function useListStatusCounts<
  Status extends string,
  P extends ListParams,
  R extends ListResponse,
>(
  statuses: readonly Status[],
  getParams: (status: Status) => P,
  fetchPage: (params: P, options: { signal: AbortSignal }) => Promise<R>,
  getQueryKey: (params: P) => readonly unknown[],
  enabled = true,
) {
  const queries = useQueries({
    queries: statuses.map((status) => {
      const params = { ...getParams(status), page: 1, pageSize: 1 };
      return {
        queryKey: [...getQueryKey(params), 'status-count'],
        queryFn: ({ signal }: { signal: AbortSignal }) =>
          fetchPage(params, { signal }),
        enabled,
      };
    }),
  });

  return new Map(
    statuses.map((status, index) => [status, queries[index]?.data?.data.total]),
  );
}
