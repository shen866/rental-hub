import { InfiniteScroll } from 'antd-mobile';

type CardListQuery = {
  data?: { data: { items: unknown[] } };
  hasNextPage: boolean;
  listKey: string;
  fetchNextPage: () => Promise<{ isError: boolean; error: unknown }>;
};

/** 下一批加载失败时保留已有卡片，并通过滚动组件提供重试。 */
export default function CardListLoader({ query }: { query: CardListQuery }) {
  const loadMore = async () => {
    const result = await query.fetchNextPage();
    if (result.isError) throw result.error;
  };

  if (!query.data?.data.items.length) return null;
  return (
    <InfiniteScroll
      key={query.listKey}
      loadMore={loadMore}
      hasMore={query.hasNextPage}
    />
  );
}
