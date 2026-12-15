import usePageState from '../../hooks/usePageState';
import { InfiniteScroll, Tag } from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  checkoutsControllerList,
  getCheckoutsControllerListQueryKey,
  CheckoutsControllerListStatus,
  useRemindersControllerList,
} from '@rental-hub/api-client';
import { Tabs } from 'antd-mobile';
import ActionCard from '../../components/ActionCard';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import { businessToday, formatDate, formatMoney } from '../../lib/format';
import { checkoutStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import { mobileStatusColor } from '../../lib/status-color';

/** 按验收状态查找跨合同的退房记录。 */
export default function CheckoutsPage() {
  const navigate = useBusinessNavigate();
  const { user, apartment } = useAuth();
  const [params] = useSearchParams();
  const canViewLeases = hasPermission(user, 'lease:view');
  const [filter, setFilter] = usePageState<string>('filter', () =>
    canViewLeases && params.get('view') === 'CHECKOUT_PENDING'
      ? 'CHECKOUT_PENDING'
      : (Object.values(CheckoutsControllerListStatus).find(
          (value) => value === params.get('status'),
        ) ?? ''),
  );
  const status = Object.values(CheckoutsControllerListStatus).find(
    (value) => value === filter,
  );
  const canView = canViewLeases || hasPermission(user, 'master_lease:view');
  const pendingView = canViewLeases && filter === 'CHECKOUT_PENDING';
  const pending = useRemindersControllerList({
    query: {
      enabled: pendingView,
      select: ({ data }) =>
        data.filter((item) => item.type === 'CHECKOUT_PENDING'),
    },
  });
  const list = useCardList(
    checkoutsControllerList,
    getCheckoutsControllerListQueryKey,
    { status, pageSize: 30 },
    { query: { enabled: canView && !pendingView } },
  );
  const rows = list.data?.data.items ?? [];
  return (
    <DetailPageLayout inShell title="退房结算" back="/dashboard">
      {canView ? (
        <>
          <Tabs
            className="content-tabs"
            activeLineMode="fixed"
            aria-label="筛选状态"
            activeKey={pendingView ? 'CHECKOUT_PENDING' : (status ?? 'ALL')}
            onChange={(value) => setFilter(value === 'ALL' ? '' : value)}
          >
            <Tabs.Tab className="tab-item" key="ALL" title="全部" />
            {canViewLeases && (
              <Tabs.Tab
                className="tab-item"
                key="CHECKOUT_PENDING"
                title="待退房"
              />
            )}
            {Object.entries(checkoutStatusLabels).map(([key, title]) => (
              <Tabs.Tab className="tab-item" key={key} title={title} />
            ))}
          </Tabs>
          {pendingView ? (
            <AsyncContent
              loading={pending.isLoading}
              error={pending.error}
              empty={!pending.data?.length}
              emptyDescription="暂无待退房记录"
              onClear={() => setFilter('')}
              onRetry={() => void pending.refetch()}
            >
              <div className="card-grid">
                {pending.data?.map((item) => (
                  <ActionCard
                    key={item.id}
                    aria-label={`${item.title}的操作`}
                    onView={() => void navigate(item.path)}
                    className="card-frame"
                    headerClassName="section-heading"
                    title={<h2>{item.title}</h2>}
                    extra={
                      <Tag
                        color={
                          item.dueDate < businessToday() ? 'danger' : 'primary'
                        }
                        fill="outline"
                      >
                        {item.dueDate < businessToday()
                          ? '已逾期'
                          : item.dueDate === businessToday()
                            ? '今天退房'
                            : '待退房'}
                      </Tag>
                    }
                  >
                    <p>约定退租日 {formatDate(item.dueDate)}</p>
                  </ActionCard>
                ))}
              </div>
            </AsyncContent>
          ) : (
            <AsyncContent
              loading={list.isLoading}
              error={list.isFetchNextPageError ? null : list.error}
              empty={!rows.length}
              emptyDescription={
                status ? '当前状态下没有退房记录' : '暂无退房验收单'
              }
              onClear={status ? () => setFilter('') : undefined}
              onRetry={() => void list.refetch()}
            >
              <div className="card-grid">
                {rows.map((row) => (
                  <ActionCard
                    key={row.id}
                    aria-label={`${formatDate(row.terminateDate)}退房验收单的操作`}
                    onView={() => void navigate(`/checkouts/${row.id}`)}
                    extra={
                      <Tag
                        className="status-tag"
                        color={mobileStatusColor(row.status)}
                        fill="outline"
                      >
                        {checkoutStatusLabels[row.status]}
                      </Tag>
                    }
                    className="card-frame"
                    headerClassName="section-heading"
                    title={
                      <h2>
                        {row.lease
                          ? [
                              !apartment && row.lease.room?.apartment?.name,
                              row.lease.room?.roomNo,
                              row.lease.tenant?.name,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '租客退租'
                          : (row.masterLease?.apartment?.name ?? '房东退房')}
                      </h2>
                    }
                  >
                    <p>退租日期 {formatDate(row.terminateDate)}</p>
                    {row.settlement && (
                      <p>
                        结算净额{' '}
                        {formatMoney(row.settlement.settlementNetAmount)}
                      </p>
                    )}
                  </ActionCard>
                ))}
              </div>
            </AsyncContent>
          )}
          {!pendingView && !!list.data?.data.items.length && (
            <InfiniteScroll
              key={list.listKey}
              hasMore={list.hasNextPage}
              loadMore={list.loadMore}
            />
          )}
        </>
      ) : (
        <p>当前账号没有查看退房记录的权限。</p>
      )}
    </DetailPageLayout>
  );
}
