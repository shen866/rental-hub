import { InfiniteScroll, Tag, Tabs } from 'antd-mobile';
import usePageState from '../../../hooks/usePageState';
import { useBusinessNavigate } from '../../../lib/businessRoutes';
import { RightOutline } from 'antd-mobile-icons';
import {
  getMigrationImportsControllerListBatchesQueryKey,
  migrationImportsControllerListBatches,
} from '@rental-hub/api-client';

import { mobileStatusColor } from '../../../lib/status-color';
import ActionCard from '../../../components/ActionCard';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../hooks/useCardList';
import { formatDateTime } from '../../../lib/format';

const statuses = {
  ALL: '全部',
  PENDING: '待确认',
  COMPLETED: '已完成',
  FAILED: '失败',
} as const;
type Filter = keyof typeof statuses;
const filters = (Object.keys(statuses) as Filter[]).map((key) => ({
  key,
  title: statuses[key],
}));

/** 按状态浏览迁入批次，滚动到底部继续加载。 */
export default function MigrationBatchHistory({
  pendingFirst,
}: {
  pendingFirst: boolean;
}) {
  const navigate = useBusinessNavigate();
  const [filter, setFilter] = usePageState<Filter>(
    'batchStatus',
    pendingFirst ? 'PENDING' : 'ALL',
  );
  const batches = useCardList(
    migrationImportsControllerListBatches,
    getMigrationImportsControllerListBatchesQueryKey,
    {
      pageSize: 20,
      status: filter === 'ALL' ? undefined : filter,
    },
  );
  const items = batches.data?.data.items ?? [];
  return (
    <section className="grid gap-2">
      <h2>迁入批次</h2>
      <div className="grid gap-3">
        <Tabs
          activeLineMode="fixed"
          className="content-tabs"
          aria-label="迁入批次状态"
          activeKey={filter}
          onChange={(key) => setFilter(key as Filter)}
        >
          {filters.map(({ key, title }) => (
            <Tabs.Tab className="tab-item" key={key} title={title} />
          ))}
        </Tabs>
        <div className="card-frame bg-surface overflow-hidden">
          <AsyncContent
            loading={batches.isLoading}
            error={batches.isFetchNextPageError ? null : batches.error}
            empty={!items.length}
            emptyDescription={
              filter === 'ALL'
                ? '暂无迁入批次'
                : `暂无${statuses[filter]}的批次`
            }
            emptyHint={
              filter === 'ALL'
                ? '上传文件或新建录入草稿后，可在这里继续办理'
                : undefined
            }
            onClear={filter === 'ALL' ? undefined : () => setFilter('ALL')}
            onRetry={() => void batches.refetch()}
          >
            {items.map((item) => (
              <ActionCard
                key={item.id}
                aria-label={`${item.fileName}的操作`}
                onView={() => void navigate(`/imports/migration/${item.id}`)}
                bodyClassName="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-y-1 gap-x-2 [&_small]:[grid-column:1_/_3]"
              >
                <strong className="min-w-0 break-words">{item.fileName}</strong>
                <Tag
                  className="status-tag"
                  color={mobileStatusColor(item.status)}
                  fill="outline"
                >
                  {statuses[item.status] ?? item.status}
                </Tag>
                <small className="text-muted tabular-nums">
                  {formatDateTime(item.createdAt)} · {item.totalRows} 行
                  {item.failedRows > 0 && (
                    <em> · {item.failedRows} 行校验失败</em>
                  )}
                </small>
                <RightOutline
                  aria-hidden="true"
                  className="col-start-3 [grid-row:1_/_3] text-muted"
                />
              </ActionCard>
            ))}
          </AsyncContent>
          {!!batches.data?.data.items.length && (
            <InfiniteScroll
              key={batches.listKey}
              hasMore={batches.hasNextPage}
              loadMore={batches.loadMore}
            />
          )}
        </div>
      </div>
    </section>
  );
}
