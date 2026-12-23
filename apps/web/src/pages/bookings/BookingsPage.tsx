import type { OperationProps } from '../operationGroups';
import usePageState from '../../hooks/usePageState';
import { useEffect, useState } from 'react';
import { AddOutline } from 'antd-mobile-icons';
import { Button, InfiniteScroll, SearchBar, Tabs, Toast } from 'antd-mobile';
import { useLocation } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { useQueryClient } from '@tanstack/react-query';
import {
  bookingsControllerList,
  getBookingsControllerListQueryKey,
  useBookingsControllerClose,
  useBookingsControllerRemove,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import useCardList from '../../hooks/useCardList';
import { businessToday, getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import BookingCard from './BookingCard';
import type { BookingsControllerListParams } from '@rental-hub/api-client';

import BookingFormPopup, {
  type BookingCollectionDraft,
} from './BookingFormPopup';

type BookingFilters = Pick<BookingsControllerListParams, 'status' | 'keyword'>;
const PAGE_SIZE = 24;

/** 查看和维护独立的预订记录。 */
export default function BookingsPage({ layout, params }: OperationProps) {
  const location = useLocation();
  const navigate = useBusinessNavigate();
  const resume = (
    location.state as { bookingDraft?: BookingCollectionDraft } | null
  )?.bookingDraft;
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [creating, setCreating] = useState(
    () => !!resume || params.get('action') === 'create',
  );
  const [filters, setFilters] = usePageState<BookingFilters>('filters', () => ({
    status: params.get('status') === 'OPEN' ? 'OPEN' : undefined,
    keyword: params.get('keyword')?.trim() || undefined,
  }));
  const [showForm, formTransition] = usePopupTarget(creating);

  const canManage = hasPermission(user, 'lease:manage');
  const canSign = canManage && hasPermission(user, 'room:view');
  const canCreate = canSign && hasPermission(user, 'payment:collect');
  const canView = canManage || hasPermission(user, 'lease:view');

  const query = useCardList(
    bookingsControllerList,
    getBookingsControllerListQueryKey,
    {
      ...filters,
      keyword: filters.keyword?.trim() || undefined,
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canView } },
  );

  const refresh = () => queryClient.invalidateQueries();
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };

  const close = useBookingsControllerClose({
    mutation: { onError, onSuccess: refresh },
  });

  const remove = useBookingsControllerRemove({
    mutation: {
      onError,
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '预订已删除' });
        await refresh();
      },
    },
  });
  const canDelete = hasPermission(user, 'data:purge');

  /** 返回收款前的页面时保留原始预订资料。 */
  async function openCollection(data: BookingCollectionDraft) {
    setCreating(false);
    await navigate(location.pathname + location.search, {
      replace: true,
      state: { bookingDraft: data },
    });
    await navigate('/bookings/collect', { state: { kind: 'booking', data } });
  }

  function closeForm() {
    setCreating(false);
    if (resume)
      void navigate(location.pathname + location.search, {
        replace: true,
        state: null,
      });
  }

  const filtered = Boolean(filters.status || filters.keyword);
  const items = query.data?.data.items ?? [];

  const nextExpiry = items.reduce(
    (first, booking) =>
      !booking.closedAt &&
      booking.checkInDate &&
      booking.checkInDate >= businessToday()
        ? Math.min(
            first,
            Date.parse(`${booking.checkInDate}T00:00:00+08:00`) + 86_400_000,
          )
        : first,
    Infinity,
  );
  useEffect(() => {
    if (!Number.isFinite(nextExpiry)) return;
    // 长期预订分段等待，避免超出浏览器定时器的最大延时。
    const delay = Math.max(
      1000,
      Math.min(nextExpiry - Date.now(), 2_147_483_647),
    );
    const timer = window.setTimeout(() => {
      void queryClient.invalidateQueries({
        queryKey: getBookingsControllerListQueryKey(),
      });
    }, delay);
    return () => window.clearTimeout(timer);
  }, [nextExpiry, query.dataUpdatedAt, queryClient]);

  return (
    <PrimaryPageLayout {...layout}>
      {canView && (
        <>
          <Tabs
            aria-label="预订状态"
            className="content-tabs"
            activeLineMode="fixed"
            activeKey={filters.status ?? 'ALL'}
            onChange={(status) =>
              setFilters({
                ...filters,
                status: status === 'OPEN' ? status : undefined,
              })
            }
          >
            <Tabs.Tab className="tab-item" key="ALL" title="全部预订" />
            <Tabs.Tab className="tab-item" key="OPEN" title="待签约" />
          </Tabs>
          <div className="list-toolbar max-[480px]:flex-wrap">
            <SearchBar
              className="list-search"
              aria-label="查找预订"
              placeholder="搜索联系人、手机号或备注"
              value={filters.keyword ?? ''}
              onChange={(keyword) => setFilters({ ...filters, keyword })}
            />
            {canSign && (
              <div className="flex gap-2 max-[480px]:w-full max-[480px]:[&>button]:flex-1">
                <Button
                  size="small"
                  className="touch-action-button"
                  onClick={() => void navigate('/rooms')}
                >
                  选房签约
                </Button>
                {canCreate && (
                  <Button
                    size="small"
                    className="touch-action-button"
                    color="primary"
                    onClick={() => setCreating(true)}
                  >
                    <AddOutline aria-hidden="true" /> 新增预订
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      )}
      {!canView && (
        <p className="supporting-text">当前账号没有查看预订的权限。</p>
      )}
      <section className="card-grid card-grid-feedback">
        {canView && (
          <AsyncContent
            loading={query.isLoading}
            error={query.data ? undefined : query.error}
            empty={!items.length}
            emptyDescription={
              filtered ? '没有符合筛选条件的预订' : '暂无预订记录'
            }
            emptyHint={
              !filtered && canCreate
                ? '使用上方「新增预订」登记入住意向'
                : undefined
            }
            onClear={filtered ? () => setFilters({}) : undefined}
            onRetry={() => void query.refetch()}
          >
            {items.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                canManage={canManage && !close.isPending}
                canSign={canSign && !close.isPending}
                onClose={() => close.mutate({ id: booking.id })}
                onDelete={
                  canDelete && !remove.isPending
                    ? () => remove.mutate({ id: booking.id })
                    : undefined
                }
              />
            ))}
          </AsyncContent>
        )}
      </section>
      {canView && !!query.data?.data.items.length && (
        <InfiniteScroll
          key={query.listKey}
          hasMore={query.hasNextPage}
          loadMore={query.loadMore}
        />
      )}
      {canCreate && showForm && (
        <BookingFormPopup
          transition={formTransition}
          draft={resume}
          onClose={closeForm}
          onSubmit={(data) => void openCollection(data)}
        />
      )}
    </PrimaryPageLayout>
  );
}
