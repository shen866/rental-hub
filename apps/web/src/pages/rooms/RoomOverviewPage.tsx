import usePageState from '../../hooks/usePageState';
import { InfiniteScroll } from 'antd-mobile';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  getRoomsControllerListQueryKey,
  roomsControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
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
  const { user, apartment } = useAuth();
  const state = useLocation().state as { signingStartIndex?: number } | null;
  const navigate = useBusinessNavigate();
  const [params] = useSearchParams();

  const [selection, setSelection] = usePageState<RoomOverviewFilters>(
    'selection',
    () => ({
      keyword: params.get('keyword') || undefined,
      apartmentId: apartment
        ? undefined
        : params.get('apartmentId') || undefined,
      availableFrom: params.get('availableFrom') || undefined,
      availableTo: params.get('availableTo') || undefined,
    }),
  );

  const canCreateLease =
    hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage');
  const canViewApartments = !apartment && hasPermission(user, 'apartment:view');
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

  const filtered = Object.values(filters).some(Boolean);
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
    <DetailPageLayout title="创建租约" back="/dashboard">
      {!canCreateLease ? (
        <p className="supporting-text">当前账号没有创建租约的权限。</p>
      ) : (
        <>
          <p className="supporting-text">
            {apartment
              ? '选择可出租房间，下一步填写租客和租期。'
              : '请选择要签约的房间'}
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
            emptyDescription={
              filtered ? '没有符合条件的可出租房间' : '今天暂无可出租房间'
            }
            emptyHint={filtered ? undefined : '可在筛选中选择其他起租日期'}
            emptyAction={
              apartment && !filtered ? (
                <button
                  className="text-primary bg-transparent border-0 p-3"
                  type="button"
                  onClick={() => void navigate('/apartments')}
                >
                  查看全部房间
                </button>
              ) : undefined
            }
            onClear={filtered ? () => setSelection({}) : undefined}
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
    </DetailPageLayout>
  );
}
