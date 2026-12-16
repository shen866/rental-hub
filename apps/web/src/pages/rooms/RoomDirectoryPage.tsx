import { useSearchParams } from 'react-router-dom';
import { InfiniteScroll, SearchBar, List, Tabs } from 'antd-mobile';
import {
  roomsControllerList,
  getRoomsControllerListQueryKey,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import useCardList from '../../hooks/useCardList';
import usePageState from '../../hooks/usePageState';
import { useBusinessNavigate } from '../../lib/businessRoutes';
import { hasPermission } from '../../lib/permissions';
import RoomStateTags from './RoomStateTags';

/** 跨公寓查看全部房态，无需公寓档案或签约权限。 */
export default function RoomDirectoryPage() {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [vacant, setVacant] = usePageState(
    'vacant',
    () => params.get('status') === 'VACANT',
  );
  const [keyword, setKeyword] = usePageState('keyword', '');
  const canView = hasPermission(user, 'room:view');
  const rooms = useCardList(
    roomsControllerList,
    getRoomsControllerListQueryKey,
    {
      keyword: keyword.trim() || undefined,
      status: vacant ? 'VACANT' : undefined,
      pageSize: 100,
    },
    { query: { enabled: canView } },
  );
  const items = rooms.data?.data.items ?? [];
  return (
    <PrimaryPageLayout title="全部房间">
      {!canView ? (
        <p>当前账号没有查看房间的权限。</p>
      ) : (
        <>
          <Tabs
            className="content-tabs"
            aria-label="房态"
            activeLineMode="fixed"
            activeKey={vacant ? 'VACANT' : 'ALL'}
            onChange={(key) => setVacant(key === 'VACANT')}
          >
            <Tabs.Tab key="ALL" title="全部" className="tab-item" />
            <Tabs.Tab key="VACANT" title="空房" className="tab-item" />
          </Tabs>
          <SearchBar
            className="list-search"
            value={keyword}
            onChange={setKeyword}
            placeholder="搜索房间号"
          />
          <AsyncContent
            loading={rooms.isLoading}
            error={rooms.isFetchNextPageError ? null : rooms.error}
            onRetry={() => void rooms.refetch()}
            empty={!items.length}
            emptyDescription={
              keyword ? '没有符合条件的房间' : vacant ? '暂无空房' : '暂无房间'
            }
            onClear={keyword ? () => setKeyword('') : undefined}
          >
            <List className="continuous-list continuous-list-native card-frame">
              {items.map((room) => (
                <List.Item
                  key={room.id}
                  className="continuous-list-row"
                  arrow
                  extra={<RoomStateTags room={room} compact />}
                  description={[room.apartment?.name, room.apartment?.address]
                    .filter(Boolean)
                    .join(' · ')}
                  onClick={() => void navigate('/rooms/' + room.id)}
                >
                  {room.roomNo}
                </List.Item>
              ))}
            </List>
          </AsyncContent>
          {rooms.hasNextPage && (
            <InfiniteScroll
              key={rooms.listKey}
              hasMore
              loadMore={rooms.loadMore}
            />
          )}
        </>
      )}
    </PrimaryPageLayout>
  );
}
