import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Tabs } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import {
  getMigrationImportsControllerListBatchesQueryKey,
  migrationImportsControllerListBatches,
} from '@rental-hub/api-client';
import StatusTag from '../../components/StatusTag';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import useCardList from '../../hooks/useCardList';
import { formatDateTime } from '../../lib/format';
import styles from './MigrationHome.module.css';

const statuses = {
  ALL: '全部',
  PENDING: '待确认',
  COMPLETED: '已完成',
  FAILED: '失败',
} as const;
type Filter = keyof typeof statuses;

/** 按状态浏览迁入批次，滚动到底部继续加载。 */
export default function MigrationBatchHistory() {
  const navigate = useNavigate();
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
        <Tabs activeKey={filter} onChange={(key) => setFilter(key as Filter)}>
          {Object.entries(statuses).map(([key, title]) => (
            <Tabs.Tab key={key} title={title} />
          ))}
        </Tabs>
        <AsyncContent
          loading={batches.isLoading}
          error={batches.isFetchNextPageError ? null : batches.error}
          empty={!items.length}
          onRetry={() => void batches.refetch()}
        >
          {items.map((item) => (
            <button
              type="button"
              key={item.id}
              className={styles.batchRow}
              onClick={() => void navigate(`/imports/migration/${item.id}`)}
            >
              <strong>{item.fileName}</strong>
              <StatusTag status={item.status} label={statuses[item.status]} />
              <small>
                {formatDateTime(item.createdAt)} · {item.totalRows} 行
                {item.failedRows > 0 && (
                  <em> · {item.failedRows} 行校验失败</em>
                )}
              </small>
              <RightOutline aria-hidden="true" className={styles.arrow} />
            </button>
          ))}
        </AsyncContent>
        <CardListLoader query={batches} />
      </div>
    </section>
  );
}
