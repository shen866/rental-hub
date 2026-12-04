import { InfiniteScroll, NavBar } from 'antd-mobile';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  getRoomsControllerListQueryKey,
  roomsControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import usePageBack from '../../hooks/usePageBack';
import useCardList from '../../hooks/useCardList';
import { today } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import RoomOverviewFilterDrawer, {
  type RoomOverviewFilters,
} from './RoomOverviewFilterDrawer';
import RoomOverviewGroups from './RoomOverviewGroups';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 24;

/** 按计划租期选择可出租房间，直接打开签约表单。 */
export default function RoomOverviewPage() {
  const goBack = usePageBack();
  const { user } = useAuth();
  const state = useLocation().state as { signingStartIndex?: number } | null;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  const canCreateLease =
    hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const availableFrom = params.get('availableFrom') || undefined;
  const availableTo = availableFrom
    ? params.get('availableTo') || undefined
    : undefined;
  const filters = {
    keyword: params.get('keyword')?.trim() || undefined,
    apartmentId: canViewApartments
      ? params.get('apartmentId') || undefined
      : undefined,
    availableFrom,
    availableTo,
  };

  const rooms = useCardList(
    roomsControllerList,
    getRoomsControllerListQueryKey,
    {
      ...filters,
      status: 'VACANT',
      availableFrom: availableFrom ?? today(),
      pageSize: PAGE_SIZE,
    },
    { query: { enabled: canCreateLease } },
  );

  const items = rooms.data?.data.items ?? [];

  const applyFilters = (filters: RoomOverviewFilters) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value);
    }
    setParams(next, { replace: true, state });
  };

  return (
    <div className={layoutStyles.page}>
      <header className={headerStyles.pageHeader}>
        <NavBar
          className={headerStyles.pageHeaderNav}
          onBack={() => goBack('/')}
        >
          <h1>创建租约</h1>
        </NavBar>
      </header>
      {!canCreateLease ? (
        <p className={layoutStyles.emptyHint}>当前账号没有创建租约的权限。</p>
      ) : (
        <>
          <p className={layoutStyles.emptyHint}>请选择要签约的房间</p>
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
            emptyDescription="没有符合当前筛选条件的可出租房间"
            onRetry={() => void rooms.refetch()}
          >
            <RoomOverviewGroups
              showListingInfo
              rooms={items}
              onOpen={(room) =>
                void navigate(
                  {
                    pathname: `/rooms/${room.id}/lease/new`,
                    search: params.toString(),
                  },
                  {
                    state: {
                      ...state,
                      signingStartIndex:
                        state?.signingStartIndex ??
                        (window.history.state as { idx?: number } | null)?.idx,
                    },
                  },
                )
              }
            />
          </AsyncContent>
          {!!rooms.data?.data.items.length && (
            <InfiniteScroll
              key={rooms.listKey}
              hasMore={rooms.hasNextPage}
              loadMore={rooms.loadMore}
            />
          )}
        </>
      )}
    </div>
  );
}
