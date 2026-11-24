import ActionButton from '../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
import { Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  bookingsControllerList,
  getBookingsControllerListQueryKey,
  useBookingsControllerClose,
  useBookingsControllerCreate,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import BookingCard from './BookingCard';
import ModuleHeader from '../../components/ModuleHeader';
import useCardList from '../../hooks/useCardList';
import { getErrorMessage } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import BookingFormPopup from './BookingFormPopup';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 24;

/** 查看和维护独立的预订记录。 */
export default function BookingsPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user, 'lease:manage');
  const canView = canManage || hasPermission(user, 'lease:view');
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();
  const query = useCardList(
    bookingsControllerList,
    getBookingsControllerListQueryKey,
    { pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const items = query.data?.data.items ?? [];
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

  return (
    <div className={layoutStyles.page}>
      <ModuleHeader
        module="rental"
        right={
          canManage && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              onClick={() => setCreating(true)}
            >
              新增预订
            </ActionButton>
          )
        }
      />
      {!canView ? (
        <p className={layoutStyles.emptyHint}>当前账号没有查看预订的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.data ? undefined : query.error}
          empty={!items.length}
          emptyDescription="暂无预订记录"
          onRetry={() => void query.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {items.map((booking) => (
              <BookingCard
                key={booking.id}
                booking={booking}
                canManage={canManage && !close.isPending}
                onClose={() => close.mutate({ id: booking.id })}
              />
            ))}
          </div>
          <CardListLoader query={query} />
        </AsyncContent>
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
