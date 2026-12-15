import { InfiniteScroll, SearchBar } from 'antd-mobile';
import { useState } from 'react';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import {
  getLeasesControllerListQueryKey,
  leasesControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import CompactTaskOverlay from '../../components/CompactTaskOverlay';
import useCardList from '../../hooks/useCardList';
import type { PopupTransition } from '../../hooks/usePopupTarget';
import RoomOverviewGroups from '../rooms/RoomOverviewGroups';

/** 选择可收费的房间租约后，进入该租约现有的临时收费表单。 */
export default function IncidentalLeasePicker({
  onClose,
  ...transition
}: PopupTransition & { onClose: () => void }) {
  const navigate = useBusinessNavigate();
  const [keyword, setKeyword] = useState('');
  const leases = useCardList(
    leasesControllerList,
    getLeasesControllerListQueryKey,
    {
      activity: 'EFFECTIVE',
      keyword: keyword.trim() || undefined,
      pageSize: 40,
    },
  );
  const rooms = (leases.data?.data.items ?? []).flatMap((lease) =>
    lease.room
      ? [
          {
            ...lease.room,
            id: lease.id,
            apartment: { name: lease.room.apartment?.name ?? '未标注公寓' },
            detail: lease.tenant?.name,
          },
        ]
      : [],
  );
  return (
    <CompactTaskOverlay
      {...transition}
      label="选择房间及租约"
      onClose={onClose}
    >
      <SearchBar
        className="list-search"
        placeholder="搜索公寓、房号或租客"
        value={keyword}
        onChange={setKeyword}
      />
      <AsyncContent
        loading={leases.isLoading}
        error={leases.error}
        onRetry={() => void leases.refetch()}
        empty={!rooms.length && !leases.hasNextPage}
        emptyDescription={
          keyword.trim() ? '没有匹配的租约' : '没有可临时收费的租约'
        }
        onClear={keyword.trim() ? () => setKeyword('') : undefined}
      >
        <RoomOverviewGroups
          rooms={rooms}
          onOpen={({ id }) =>
            void navigate(`/leases/${id}/collect?purpose=incidental`)
          }
        />
        <InfiniteScroll
          key={leases.listKey}
          loadMore={leases.loadMore}
          hasMore={!!leases.hasNextPage}
        />
      </AsyncContent>
    </CompactTaskOverlay>
  );
}
