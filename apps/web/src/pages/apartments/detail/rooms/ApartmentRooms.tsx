import usePageState from '../../../../hooks/usePageState';
import { AddOutline, SetOutline } from 'antd-mobile-icons';
import {
  Button,
  Segmented,
  Tabs,
  SearchBar,
  InfiniteScroll,
} from 'antd-mobile';
import { useState } from 'react';
import { useBusinessNavigate } from '../../../../lib/businessRoutes';
import { useSearchParams } from 'react-router-dom';
import useCardList from '../../../../hooks/useCardList';
import { roomStatusLabels } from '../../../../lib/labels';
import {
  roomsControllerList,
  getRoomsControllerListQueryKey,
  type RoomsControllerListStatus,
  type Room,
} from '@rental-hub/api-client';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import RoomActionSheet from './RoomActionSheet';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import RoomMatrixFloors from '../../../rooms/RoomMatrixFloors';
import { compareRoomsByFloorAndNumber } from '../../../rooms/room';
import ApartmentRoomListItem from './ApartmentRoomListItem';
import RoomEditPopup from '../../../rooms/RoomEditPopup';

type ApartmentRoomMode = 'operating' | 'evaluating' | 'terminated';

/** 按公寓阶段展示紧凑房间列表或速览，支持查看与编辑房间资料。 */
export default function ApartmentRooms({
  apartmentId,
  standalone = false,
  mode,
  onChanged,
  canView,
  canManage,
}: {
  apartmentId: string;
  standalone?: boolean;
  mode: ApartmentRoomMode;
  onChanged: () => void;
  canView: boolean;
  canManage: boolean;
}) {
  const navigate = useBusinessNavigate();
  const [view, setView] = usePageState<'matrix' | 'list'>('view', 'matrix');
  const [actionRoomId, setActionRoomId] = useState<string | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [params] = useSearchParams();
  const [keyword, setKeyword] = usePageState('roomNumber', '');
  const [status, setStatus] = usePageState<RoomsControllerListStatus | ''>(
    'roomStatus',
    () => (standalone && params.get('status') === 'VACANT' ? 'VACANT' : ''),
  );
  const filtered = !!(status || keyword.trim());
  const query = useCardList(
    roomsControllerList,
    getRoomsControllerListQueryKey,
    {
      apartmentId,
      pageSize: 100,
      keyword: keyword.trim() || undefined,
      status: status || undefined,
    },
    { query: { enabled: canView } },
  );
  const handleSaved = () => {
    void query.refetch();
    onChanged();
  };
  const rooms = [...(query.data?.data.items ?? [])].sort(
    compareRoomsByFloorAndNumber,
  );
  const actionRoom = rooms.find((room) => room.id === actionRoomId);
  const [menuRoom, menuTransition] = usePopupTarget(actionRoom);
  const [formRoom, editTransition] = usePopupTarget(editingRoom);
  const evaluating = mode === 'evaluating';
  const editable = canManage && mode !== 'terminated';
  return (
    <>
      {standalone && canView && (
        <>
          <SearchBar
            className="list-search"
            placeholder="搜索房间号"
            aria-label="搜索房间号"
            value={keyword}
            onChange={setKeyword}
          />
          <Tabs
            className="content-tabs"
            aria-label="房间状态"
            activeLineMode="fixed"
            activeKey={status || 'ALL'}
            onChange={(key) =>
              setStatus(key === 'ALL' ? '' : (key as RoomsControllerListStatus))
            }
          >
            <Tabs.Tab className="tab-item" key="ALL" title="全部" />
            {[
              'VACANT',
              'OCCUPIED',
              'PENDING_MOVE_IN',
              'PENDING_MOVE_OUT',
              'PENDING_START',
              'EXITED',
            ].map((key) => (
              <Tabs.Tab
                className="tab-item"
                key={key}
                title={roomStatusLabels[key]}
              />
            ))}
          </Tabs>
        </>
      )}
      <div
        className="[--toolbar-inset-left:var(--detail-list-inset-left,calc(var(--page-gutter)_+_env(safe-area-inset-left,0px)))]
        [--toolbar-inset-right:var(--detail-list-inset-right,calc(var(--page-gutter)_+_env(safe-area-inset-right,0px)))]
        sticky
        top-[var(--detail-list-sticky-top,calc(var(--page-header-nav-height)_+_2_*_var(--page-header-block-padding)_+_env(safe-area-inset-top,0px)))]
        [z-index:var(--detail-list-z-index,10)] items-center gap-2
        ml-[calc(0px_-_var(--toolbar-inset-left))] mr-[calc(0px_-_var(--toolbar-inset-right))]
        [padding:var(--space-8)_var(--toolbar-inset-right)_var(--space-8)_var(--toolbar-inset-left)]
        [background:var(--detail-list-background,var(--page-bg))] flex flex-wrap"
      >
        <Segmented
          className="view-switch"
          aria-label="房间显示方式"
          options={[
            { value: 'matrix', label: '速览' },
            { value: 'list', label: '列表' },
          ]}
          value={view}
          onChange={(value) => setView(value as typeof view)}
        />
        <span className="text-ui-meta text-muted whitespace-nowrap">
          {query.data ? `共 ${query.data.data.total} 间` : '房间'}
        </span>
        <div className="ms-auto">
          {editable && (
            <Button
              size="small"
              className="brand-foreground"
              color="primary"
              fill="outline"
              disabled={query.isLoading || query.isError || !canView}
              onClick={() =>
                void navigate(`/apartments/${apartmentId}/rooms/batch`)
              }
            >
              {standalone ? (
                <SetOutline aria-hidden="true" />
              ) : (
                <AddOutline aria-hidden="true" />
              )}
              {standalone ? '房间管理' : '批量添加'}
            </Button>
          )}
        </div>
      </div>
      {!canView ? (
        <p className="supporting-text">当前账号没有查看房间的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.isFetchNextPageError ? null : query.error}
          empty={!rooms.length}
          emptyDescription={filtered ? '没有符合条件的房间' : '尚未添加房间'}
          emptyHint={
            filtered || !editable
              ? undefined
              : standalone
                ? '在「房间管理」中按楼层批量建房，或直接新增一间。'
                : '使用「批量添加」按楼层和编号建房。'
          }
          onClear={
            filtered
              ? () => {
                  setKeyword('');
                  setStatus('');
                }
              : undefined
          }
          emptyAction={
            !filtered && standalone && editable ? (
              <Button
                color="primary"
                size="small"
                onClick={() =>
                  void navigate(
                    `/apartments/${apartmentId}/rooms/batch?action=new`,
                  )
                }
              >
                新增房间
              </Button>
            ) : undefined
          }
          onRetry={() => void query.refetch()}
        >
          {view === 'list' ? (
            <div className="card-grid">
              {rooms.map((room) => (
                <ApartmentRoomListItem
                  key={room.id}
                  room={room}
                  evaluating={evaluating}
                  onOpen={() => setActionRoomId(room.id)}
                />
              ))}
            </div>
          ) : (
            <RoomMatrixFloors
              className={standalone ? 'grid gap-4' : 'card-grid'}
              rooms={rooms}
              showListingInfo={standalone}
              action={!standalone && evaluating && editable ? 'edit' : 'view'}
              onOpen={setEditingRoom}
            />
          )}
        </AsyncContent>
      )}
      {canView && !!rooms.length && (
        <InfiniteScroll
          key={query.listKey}
          loadMore={query.loadMore}
          hasMore={!!query.hasNextPage}
        />
      )}
      {canView && menuRoom && (
        <RoomActionSheet
          room={menuRoom}
          transition={menuTransition}
          operating={mode === 'operating'}
          editable={editable}
          onClose={() => setActionRoomId(null)}
          onEdit={() => setEditingRoom(menuRoom)}
        />
      )}
      {canView && formRoom && (
        <RoomEditPopup
          room={formRoom}
          {...editTransition}
          hardwareOnly={evaluating}
          onClose={() => setEditingRoom(null)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
}
