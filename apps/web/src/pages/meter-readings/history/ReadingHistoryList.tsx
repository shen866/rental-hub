import { Card, InfiniteScroll } from 'antd-mobile';
import {
  getMeterReadingsControllerListQueryKey,
  meterReadingsControllerList,
} from '@rental-hub/api-client';
import DescriptionList from '../../../components/DescriptionList/DescriptionList';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../hooks/useCardList';
import ReadingHistoryCard from './ReadingHistoryCard';
import { pairReadings } from './reading-history';

/** 展示单房的历史表号和每月水电读数，按页滚动加载。 */
export default function ReadingHistoryList({
  emptyDescription,
  scope,
  room,
}: {
  emptyDescription: string;
  scope: { roomId: string } | { leaseId: string };
  room: { apartmentName?: string; roomNo: string };
}) {
  const history = useCardList(
    meterReadingsControllerList,
    getMeterReadingsControllerListQueryKey,
    { ...scope, pageSize: 20 },
  );
  const readings = history.data?.data.items ?? [];
  const pairs = pairReadings(readings);
  const meterFields = [
    { type: 'WATER', label: '水表表号' },
    { type: 'POWER', label: '电表表号' },
  ].map(({ type, label }) => {
    const codes = new Set(
      readings
        .filter((reading) => reading.meterType === type)
        .map((reading) => reading.meterCode)
        .filter(Boolean),
    );
    return {
      label,
      value: codes.size
        ? [...codes].map((code) => (
            <span className="block" key={code}>
              {code}
            </span>
          ))
        : '—',
    };
  });
  return (
    <div className="grid gap-2">
      <Card className="card-frame">
        <DescriptionList
          layout="stacked"
          mobileColumns={2}
          items={[
            {
              label: '公寓',
              value: room.apartmentName ?? readings[0]?.apartmentName ?? '—',
            },
            { label: '房间', value: room.roomNo },
            ...(readings.length ? meterFields : []),
          ]}
        />
      </Card>
      <AsyncContent
        loading={history.isLoading}
        error={history.isFetchNextPageError ? null : history.error}
        empty={!readings.length}
        emptyDescription={emptyDescription}
        onRetry={() => void history.refetch()}
      >
        <div className="grid gap-2">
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
    </div>
  );
}
