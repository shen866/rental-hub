import { useEffect } from 'react';
import { AddOutline } from 'antd-mobile-icons';
import { Button, InfiniteScroll, Toast } from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  bookingsControllerList,
  getBookingsControllerListQueryKey,
  useBookingsControllerClose,
  useBookingsControllerCreate,
} from '@rental-hub/api-client';
import usePopupTarget from '../../hooks/usePopupTarget';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import useCardList from '../../hooks/useCardList';
import { businessToday, getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import BookingCard from './BookingCard';
import BookingFilterDrawer, {
  type BookingFilters,
} from './BookingFilterDrawer';
import BookingFormPopup from './BookingFormPopup';

const PAGE_SIZE = 24;

/** 查看和维护独立的预订记录。 */
export default function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const canManage = hasPermission(user, 'lease:manage');
  const canCreate =
    canManage &&
    hasPermission(user, 'payment:collect') &&
    hasPermission(user, 'room:view');
  const [showForm, formTransition] = usePopupTarget(
    params.get('action') === 'create',
  );
  const canView = canManage || hasPermission(user, 'lease:view');

  const filters: BookingFilters = {
    status: params.get('status') === 'OPEN' ? 'OPEN' : undefined,
    keyword: params.get('keyword')?.trim() || undefined,
  };
  const query = useCardList(
    bookingsControllerList,
    getBookingsControllerListQueryKey,
    { ...filters, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );

  const refresh = () => queryClient.invalidateQueries();
  const onError = (error: unknown) => {
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  };

  const create = useBookingsControllerCreate({
    mutation: {
      onError,
      onSuccess: async () => {
        setCreating(false);
        await refresh();
      },
    },
  });
  const close = useBookingsControllerClose({
    mutation: { onError, onSuccess: refresh },
  });

  function setCreating(open: boolean) {
    const next = new URLSearchParams(params);
    if (open) next.set('action', 'create');
    else next.delete('action');
    setParams(next, { replace: true });
  }

  function applyFilters({ status, keyword }: BookingFilters) {
    const next = new URLSearchParams(params);
    if (status) next.set('status', status);
    else next.delete('status');
    const term = keyword?.trim();
    if (term) next.set('keyword', term);
    else next.delete('keyword');
    setParams(next, { replace: true });
  }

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
    <DetailPageLayout title="预订" back="/">
      {canView && (
        <div className="flex items-center justify-between gap-3">
          <BookingFilterDrawer filters={filters} onApply={applyFilters} />
          {canCreate && (
            <Button color="primary" onClick={() => setCreating(true)}>
              <AddOutline aria-hidden="true" /> 新增预订
            </Button>
          )}
        </div>
      )}
      {!canView && (
        <p className="text-muted text-ui-secondary leading-ui-body">
          当前账号没有查看预订的权限。
        </p>
      )}
      <section
        className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2 empty:hidden
        [&>[role=status]]:col-span-full [&>[role=alert]]:col-span-full"
      >
        {canView && (
          <AsyncContent
            loading={query.isLoading}
            error={query.data ? undefined : query.error}
            empty={!items.length}
            emptyDescription={
              filters.status || filters.keyword
                ? '没有符合筛选条件的预订'
                : '暂无预订记录'
            }
            onRetry={() => void query.refetch()}
          >
            {items.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                canManage={canManage && !close.isPending}
                canSign={
                  canManage &&
                  hasPermission(user, 'room:view') &&
                  !close.isPending
                }
                onClose={() => close.mutate({ id: booking.id })}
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
          pending={create.isPending}
          onClose={() => setCreating(false)}
          onSubmit={(data) => create.mutate({ data })}
        />
      )}
    </DetailPageLayout>
  );
}
