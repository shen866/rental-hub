import { Button, Dialog, Tag, Toast } from 'antd-mobile';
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
import EntityCard from '../../components/EntityCard';
import PageHeader from '../../components/PageHeader';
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
      <PageHeader
        title="预订记录"
        back="/"
        right={
          canManage && (
            <Button
              size="small"
              color="primary"
              onClick={() => setCreating(true)}
            >
              新增预订
            </Button>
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
              <EntityCard
                key={booking.id}
                entityType="booking"
                title={booking.contactName ?? '历史预订'}
                subtitle={booking.phone}
                status={
                  <Tag color={booking.closedAt ? 'default' : 'primary'}>
                    {booking.closedAt ? '已结束' : '跟进中'}
                  </Tag>
                }
                actions={
                  canManage &&
                  !booking.closedAt && (
                    <Button
                      size="small"
                      fill="outline"
                      disabled={close.isPending}
                      onClick={async () => {
                        if (
                          await Dialog.confirm({
                            content: '结束这条预订记录？',
                          })
                        )
                          close.mutate({ id: booking.id });
                      }}
                    >
                      结束预订
                    </Button>
                  )
                }
              >
                {booking.note && (
                  <p className={layoutStyles.emptyHint}>{booking.note}</p>
                )}
              </EntityCard>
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
