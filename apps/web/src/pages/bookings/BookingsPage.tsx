import { AddOutline } from 'antd-mobile-icons';
import { Button, InfiniteScroll, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  bookingsControllerList,
  getBookingsControllerListQueryKey,
  useBookingsControllerClose,
  useBookingsControllerCreate,
} from '@rental-hub/api-client';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import ModuleHeader from '../../layout/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import { getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import BookingCard from './BookingCard';
import BookingFormPopup from './BookingFormPopup';
import cardListStyles from '../../styles/card-list.module.css';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 24;

/** 查看和维护独立的预订记录。 */
export default function BookingsPage() {
  const { user } = useAuth();
  const desktop = useDesktopLayout();
  const queryClient = useQueryClient();

  const [creating, setCreating] = useState(false);

  const canManage = hasPermission(user, 'lease:manage');
  const canView = canManage || hasPermission(user, 'lease:view');

  const query = useCardList(
    bookingsControllerList,
    getBookingsControllerListQueryKey,
    { pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );

  const refresh = () =>
    queryClient.invalidateQueries({
      queryKey: getBookingsControllerListQueryKey(),
    });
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

  const items = query.data?.data.items ?? [];

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader module="rental" />
      {!canView && (
        <p className={layoutStyles.emptyHint}>当前账号没有查看预订的权限。</p>
      )}
      <section className={`${layoutStyles.entityList} ${cardListStyles.list}`}>
        {canManage && (
          <div className={cardListStyles.create}>
            <Button
              size={desktop ? 'small' : 'middle'}
              shape={desktop ? 'default' : 'rounded'}
              color="primary"
              onClick={() => setCreating(true)}
            >
              <AddOutline aria-hidden="true" /> 新增预订
            </Button>
          </div>
        )}
        {canView && (
          <AsyncContent
            loading={query.isLoading}
            error={query.data ? undefined : query.error}
            empty={!items.length}
            emptyDescription="暂无预订记录"
            onRetry={() => void query.refetch()}
          >
            {items.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                canManage={canManage && !close.isPending}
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
      {creating && (
        <BookingFormPopup
          pending={create.isPending}
          onClose={() => setCreating(false)}
          onSubmit={(data) => create.mutate({ data })}
        />
      )}
    </div>
  );
}
