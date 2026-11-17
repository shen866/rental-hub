import {
  getRoomsControllerListQueryKey,
  roomsControllerList,
  type Room,
} from '@rental-hub/api-client';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import PageHeader from '../../components/PageHeader';
import useCardList from '../../hooks/useCardList';
import { today } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import LeaseCreatePopup from './LeaseCreatePopup';
import RoomOverviewFilterDrawer, {
  type RoomOverviewFilters,
} from './RoomOverviewFilterDrawer';
import RoomOverviewGroups from './RoomOverviewGroups';
import layoutStyles from '../../styles/layout.module.css';

const PAGE_SIZE = 24;

/** 按计划租期选择可出租房间，直接打开签约表单。 */
export default function RoomOverviewPage() {
  const { user } = useAuth();
  const canCreateLease =
    hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage');
  const canViewApartments = hasPermission(user, 'apartment:view');
  const [selectedRoom, setSelectedRoom] = useState<Room>();
  const [params, setParams] = useSearchParams();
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
    setParams(next, { replace: true });
  };

  return (
    <div className={layoutStyles.page}>
      <PageHeader title="创建租约" back="/" />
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
            <RoomOverviewGroups rooms={items} onOpen={setSelectedRoom} />
          </AsyncContent>
          <CardListLoader query={rooms} />
          {selectedRoom && (
            <LeaseCreatePopup
              room={selectedRoom}
              roomId={selectedRoom.id}
              initialStartDate={availableFrom}
              initialEndDate={availableTo}
              visible
              onClose={() => setSelectedRoom(undefined)}
            />
          )}
        </>
      )}
    </div>
  );
}
