import { InfiniteScroll, NavBar } from 'antd-mobile';
import { useState } from 'react';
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

const PAGE_SIZE = 24;

/** 按计划租期选择可出租房间，直接打开签约表单。 */
export default function RoomOverviewPage() {
  const goBack = usePageBack();
  const { user } = useAuth();
  const state = useLocation().state as { signingStartIndex?: number } | null;
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [selection, setSelection] = useState<RoomOverviewFilters>(() => ({
    keyword: params.get('keyword') || undefined,
    apartmentId: params.get('apartmentId') || undefined,
    availableFrom: params.get('availableFrom') || undefined,
    availableTo: params.get('availableTo') || undefined,
  }));

  const canCreateLease =
    hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const availableFrom = selection.availableFrom || undefined;
  const availableTo = availableFrom
    ? selection.availableTo || undefined
    : undefined;
  const filters = {
    keyword: selection.keyword?.trim() || undefined,
    apartmentId: canViewApartments ? selection.apartmentId : undefined,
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

  /** 用当前选择的租期预填签约表单，并记录签约流程的起点。 */
  function openLeaseForm({ id }: { id: string }) {
    const search = new URLSearchParams();
    if (availableFrom) search.set('availableFrom', availableFrom);
    if (availableTo) search.set('availableTo', availableTo);
    void navigate(
      { pathname: `/rooms/${id}/lease/new`, search: search.toString() },
      {
        state: {
          ...state,
          signingStartIndex:
            state?.signingStartIndex ??
            (window.history.state as { idx?: number } | null)?.idx,
        },
      },
    );
  }

  return (
    <div className="flex flex-col gap-(--section-gap)">
      <header className="page-header">
        <NavBar
          className="[--height:var(--page-header-nav-height)]"
          onBack={() => goBack('/dashboard')}
        >
          <h1>创建租约</h1>
        </NavBar>
      </header>
      {!canCreateLease ? (
        <p className="text-muted text-ui-secondary leading-ui-body">
          当前账号没有创建租约的权限。
        </p>
      ) : (
        <>
          <p className="text-muted text-ui-secondary leading-ui-body">
            请选择要签约的房间
          </p>
          <RoomOverviewFilterDrawer
            filters={filters}
            onApply={setSelection}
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
              onOpen={openLeaseForm}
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
