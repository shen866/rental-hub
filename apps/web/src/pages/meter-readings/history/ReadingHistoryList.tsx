import { InfiniteScroll } from 'antd-mobile';
import {
  getMeterReadingsControllerListQueryKey,
  meterReadingsControllerList,
  type MeterReadingsControllerListParams,
} from '@rental-hub/api-client';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../hooks/useCardList';
import ReadingHistoryCard from './ReadingHistoryCard';
import { pairReadings } from './reading-history';
import layoutStyles from '../../../styles/layout.module.css';
/** 按筛选条件展示成对的历史水电读数及最近更正信息，按页滚动加载。 */
export default function ReadingHistoryList({
  emptyDescription,
  filters,
}: {
  emptyDescription: string;
  filters: Omit<MeterReadingsControllerListParams, 'page' | 'pageSize'>;
}) {
  const history = useCardList(
    meterReadingsControllerList,
    getMeterReadingsControllerListQueryKey,
    { ...filters, pageSize: 20 },
  );
  const readings = history.data?.data.items ?? [];
  const pairs = pairReadings(readings);
  return (
    <>
      <AsyncContent
        loading={history.isLoading}
        error={history.isFetchNextPageError ? null : history.error}
        empty={!readings.length}
        emptyDescription={emptyDescription}
        onRetry={() => void history.refetch()}
      >
        <div className={layoutStyles.entityList}>
          {pairs.map((pair) => (
            <ReadingHistoryCard key={pair.key} pair={pair} />
          ))}
        </div>
      </AsyncContent>
      {!!history.data?.data.items.length && (
        <InfiniteScroll
          key={history.listKey}
          hasMore={history.hasNextPage}
          loadMore={history.loadMore}
        />
      )}
    </>
  );
}
