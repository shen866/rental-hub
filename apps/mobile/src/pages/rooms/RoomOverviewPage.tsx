import {
  getRoomsControllerListQueryKey,
  RoomStatus,
  roomsControllerList,
} from '@rental-hub/api-client';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import AsyncContent from '../../components/AsyncContent';
import CardListLoader from '../../components/CardListLoader';
import { SearchBar, Tabs } from '../../components/FieldControls';
import PageHeader from '../../components/PageHeader';
import useCardList from '../../hooks/useCardList';
import { roomStatusLabels } from '../../lib/labels';
import { hasPermission } from '../../lib/permissions';
import RoomOverviewGroups from './RoomOverviewGroups';

const PAGE_SIZE = 24;
const filterStatuses = [RoomStatus.VACANT, RoomStatus.OCCUPIED];

/** 跨公寓查看房态和挂牌资料，返回列表时保留筛选条件。 */
export default function RoomOverviewPage() {
  const { user } = useAuth();
  const canView = hasPermission(user, 'room:view');
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const keyword = params.get('keyword') ?? '';
  const status = filterStatuses.find((value) => value === params.get('status'));
  const rooms = useCardList(
    roomsControllerList,
    getRoomsControllerListQueryKey,
    { keyword: keyword.trim() || undefined, status, pageSize: PAGE_SIZE },
    { query: { enabled: canView } },
  );
  const items = rooms.data?.data.items ?? [];

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  return (
    <div className="page">
      <PageHeader title="房间速览" back="/" />
      {!canView ? (
        <p className="empty-hint">当前账号没有查看房间的权限。</p>
      ) : (
        <>
          <div className="filter-panel">
            <SearchBar
              placeholder="搜索房号"
              value={keyword}
              onChange={(value) => updateFilter('keyword', value)}
            />
            <Tabs
              activeKey={status ?? 'all'}
              onChange={(value) =>
                updateFilter('status', value === 'all' ? '' : value)
              }
            >
              <Tabs.Tab key="all" title="全部" />
              {filterStatuses.map((value) => (
                <Tabs.Tab key={value} title={roomStatusLabels[value]} />
              ))}
            </Tabs>
            {rooms.data && (
              <span className="form-field-label" aria-live="polite">
                共 {rooms.data.data.total} 间
              </span>
            )}
          </div>
          <AsyncContent
            loading={rooms.isLoading}
            error={rooms.data ? undefined : rooms.error}
            empty={!items.length}
            emptyDescription="没有符合当前筛选条件的房间"
            onRetry={() => void rooms.refetch()}
          >
            <RoomOverviewGroups
              rooms={items}
              onOpen={(room) => void navigate(`/rooms/${room.id}`)}
            />
          </AsyncContent>
          <CardListLoader query={rooms} />
        </>
      )}
    </div>
  );
}
