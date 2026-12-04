import { Card, InfiniteScroll, Tag, Tabs } from 'antd-mobile';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RightOutline } from 'antd-mobile-icons';
import {
  getMigrationImportsControllerListBatchesQueryKey,
  migrationImportsControllerListBatches,
} from '@rental-hub/api-client';
import cardStyles from '../../../styles/card.module.css';
import { mobileStatusColor } from '../../../lib/status-color';
import AsyncContent from '../../../components/AsyncContent/AsyncContent';
import useCardList from '../../../hooks/useCardList';
import { formatDateTime } from '../../../lib/format';
import localStyles from './MigrationBatchHistory.module.css';
import statusStyles from '../../../styles/status-tag.module.css';
import tabStyles from '../../../styles/page-tabs.module.css';
import styles from './MigrationHome.module.css';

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
export default function MigrationBatchHistory() {
  const [filter, setFilter] = useState<Filter>('ALL');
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
    <section className={styles.history}>
      <h2>迁入批次</h2>
      <div className={styles.historyPanel}>
        <Tabs
          className={tabStyles.contentTabs}
          aria-label="迁入批次状态"
          activeKey={filter}
          onChange={(key) => setFilter(key as Filter)}
        >
          {filters.map(({ key, title }) => (
            <Tabs.Tab className={tabStyles.tabItem} key={key} title={title} />
          ))}
        </Tabs>
        <AsyncContent
          loading={batches.isLoading}
          error={batches.isFetchNextPageError ? null : batches.error}
          empty={!items.length}
          onRetry={() => void batches.refetch()}
        >
          {items.map((item) => (
            <Link
              className={cardStyles.cardLink}
              key={item.id}
              to={`/imports/migration/${item.id}`}
            >
              <Card bodyClassName={localStyles.batch}>
                <strong>{item.fileName}</strong>
                <Tag
                  className={statusStyles.statusTag}
                  color={mobileStatusColor(item.status)}
                  fill="outline"
                >
                  {statuses[item.status] ?? item.status}
                </Tag>
                <small>
                  {formatDateTime(item.createdAt)} · {item.totalRows} 行
                  {item.failedRows > 0 && (
                    <em> · {item.failedRows} 行校验失败</em>
                  )}
                </small>
                <RightOutline
                  aria-hidden="true"
                  className={localStyles.arrow}
                />
              </Card>
            </Link>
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
    </section>
  );
}
