import {
  getRoomsControllerListQueryKey,
  roomsControllerList,
} from '@rental-hub/api-client';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import PageHeader from '../../components/PageHeader';
import useCardList from '../../hooks/useCardList';
import { hasPermission } from '../../lib/permissions';
import RoomOverviewFilterDrawer, {
  roomOverviewStatuses,
  type RoomOverviewFilters,
} from './RoomOverviewFilterDrawer';
import RoomOverviewGroups from './RoomOverviewGroups';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 24;

/** 跨公寓查看房态和挂牌资料，返回列表时保留筛选条件。 */
export default function RoomOverviewPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'room:view');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = roomOverviewStatuses.find(
    (value) => value === params.get('status'),
  );
  const availableFrom =
    status === 'VACANT' ? params.get('availableFrom') || undefined : undefined;
  const availableTo = availableFrom
    ? params.get('availableTo') || undefined
    : undefined;
  const filters = {
    keyword: params.get('keyword')?.trim() || undefined,
    apartmentId: canViewApartments
      ? params.get('apartmentId') || undefined
      : undefined,
    status,
    availableFrom,
    availableTo,
  };
  const rooms = useCardList(
    roomsControllerList,
    getRoomsControllerListQueryKey,
    { ...filters, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const items = rooms.data?.data.items ?? [];

  const applyFilters = (filters: RoomOverviewFilters) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const leasePeriod = new URLSearchParams();
  if (availableFrom) leasePeriod.set('availableFrom', availableFrom);
  if (availableTo) leasePeriod.set('availableTo', availableTo);

  return (
    <div className={layoutStyles.page}>
      <PageHeader title="房间速览" back="/" />
      {!canView ? (
        <p className={layoutStyles.emptyHint}>当前账号没有查看房间的权限。</p>
      ) : (
        <>
          <RoomOverviewFilterDrawer
            filters={filters}
            onApply={applyFilters}
            canViewApartments={canViewApartments}
            total={rooms.data?.data.total}
          />
          <AsyncContent
            loading={rooms.isLoading}
            error={rooms.data ? undefined : rooms.error}
            empty={!items.length}
            emptyDescription="没有符合当前筛选条件的房间"
            onRetry={() => void rooms.refetch()}
          >
            <RoomOverviewGroups
              rooms={items}
              onOpen={(room) =>
                void navigate({
                  pathname: `/rooms/${room.id}`,
                  search: leasePeriod.toString(),
                })
              }
            />
          </AsyncContent>
          <CardListLoader query={rooms} />
        </>
      )}
    </div>
  );
}
