import { useMemo } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';

type ListParams = { page?: number; pageSize?: number };
type ListResponse = { data: { items: unknown[]; total: number } };

/** 复用生成的请求和缓存键，按页追加卡片并保留统一响应结构。 */
export default function useCardList<
  P extends ListParams,
  R extends ListResponse,
>(
  fetchPage: (params: P, options: { signal: AbortSignal }) => Promise<R>,
  getQueryKey: (params: P) => readonly unknown[],
  params: P & { pageSize: number },
  options?: { query?: { enabled?: boolean } },
) {
  const queryKey = [...getQueryKey(params), 'infinite'];
  const listKey = JSON.stringify(queryKey);
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      fetchPage({ ...params, page: pageParam }, { signal }),
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPageParam * params.pageSize < lastPage.data.total
        ? lastPageParam + 1
        : undefined,
    enabled: options?.query?.enabled,
  });
  const data = useMemo(() => {
    const first = query.data?.pages[0];
    if (!first || !query.data) return undefined;
    return {
      ...first,
      data: {
        ...first.data,
        items: query.data.pages.flatMap((page) => page.data.items),
      },
    };
  }, [query.data]);

  async function loadMore() {
    await query.fetchNextPage({ throwOnError: true });
  }

  return { ...query, data, listKey, loadMore };
}
