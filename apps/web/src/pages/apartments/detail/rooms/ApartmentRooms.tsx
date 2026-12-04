import { AddOutline } from 'antd-mobile-icons';
import { Button, Segmented, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useRoomsControllerList,
  useRoomsControllerRemove,
  type Room,
} from '@rental-hub/api-client';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import RoomActionSheet from './RoomActionSheet';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { getErrorMessage } from '../../../../lib/format';
import RoomMatrixFloors from '../../../rooms/RoomMatrixFloors';
import { compareRoomsByFloorAndNumber } from '../../../rooms/room';
import ApartmentRoomListItem from './ApartmentRoomListItem';
import RoomEditPopup from '../../../rooms/RoomEditPopup';

type ApartmentRoomMode = 'operating' | 'evaluating' | 'terminated';

/** 按公寓阶段展示紧凑房间列表或速览，并保留资料编辑与删除约束。 */
export default function ApartmentRooms({
  apartmentId,
  mode,
  onChanged,
  canView,
  canManage,
}: {
  apartmentId: string;
  mode: ApartmentRoomMode;
  onChanged: () => void;
  canView: boolean;
  canManage: boolean;
}) {
  const navigate = useNavigate();
  const [view, setView] = useState<'matrix' | 'list'>('matrix');
  const [actionRoomId, setActionRoomId] = useState<string | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const query = useRoomsControllerList(
    { apartmentId, pageSize: 1000 },
    { query: { enabled: canView } },
  );
  const handleSaved = () => {
    void query.refetch();
    onChanged();
  };
  const remove = useRoomsControllerRemove({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '房间已删除' });
        handleSaved();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const rooms = [...(query.data?.data.items ?? [])].sort(
    compareRoomsByFloorAndNumber,
  );
  const actionRoom = rooms.find((room) => room.id === actionRoomId);
  const [menuRoom, menuTransition] = usePopupTarget(actionRoom);
  const [formRoom, editTransition] = usePopupTarget(editingRoom);
  const evaluating = mode === 'evaluating';
  const editable = canManage && mode !== 'terminated';
  /** 仅在确认后调用删除接口，由服务端校验合同和退房结算。 */
  const deleteRoom = async (room: Room) => {
    if (remove.isPending) return;
    if (
      await Dialog.confirm({
        content: `确认删除房间 ${room.roomNo}？存在未解约的合同或尚未完成的退房结算时，不能删除。`,
      })
    )
      remove.mutate({ id: room.id });
  };

  return (
    <>
      <div
        className="[--toolbar-inset-left:var(--detail-list-inset-left,calc(var(--page-gutter)_+_env(safe-area-inset-left,0px)))]
        [--toolbar-inset-right:var(--detail-list-inset-right,calc(var(--page-gutter)_+_env(safe-area-inset-right,0px)))]
        sticky
        top-[var(--detail-list-sticky-top,calc(var(--page-header-nav-height)_+_2_*_var(--page-header-block-padding)_+_env(safe-area-inset-top,0px)))]
        [z-index:var(--detail-list-z-index,10)] items-center gap-1 mb-3
        ml-[calc(0px_-_var(--toolbar-inset-left))] mr-[calc(0px_-_var(--toolbar-inset-right))]
        [padding:var(--space-8)_var(--toolbar-inset-right)_var(--space-8)_var(--toolbar-inset-left)]
        [background:var(--detail-list-background,var(--page-bg))] flex flex-wrap"
      >
        <Segmented
          aria-label="房间显示方式"
          options={[
            { value: 'matrix', label: '速览' },
            { value: 'list', label: '列表' },
          ]}
          value={view}
          onChange={(value) => setView(value as typeof view)}
        />
        <span className="text-ui-meta text-muted whitespace-nowrap">
          {canView ? `共 ${query.data?.data.total ?? rooms.length} 间` : '房间'}
        </span>
        <div className="ms-auto">
          {editable && (
            <Button
              size="small"
              color="primary"
              fill="outline"
              disabled={query.isLoading || query.isError || !canView}
              onClick={() =>
                void navigate(`/apartments/${apartmentId}/rooms/batch`)
              }
            >
              <AddOutline aria-hidden="true" />
              批量添加
            </Button>
          )}
        </div>
      </div>
      {!canView ? (
        <p className="text-muted text-ui-secondary leading-ui-body">
          当前账号没有查看房间的权限。
        </p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!rooms.length}
          onRetry={() => void query.refetch()}
        >
          {view === 'list' ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2">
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
              className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,320px),1fr))] gap-2"
              rooms={rooms}
              action={evaluating && editable ? 'edit' : 'view'}
              onOpen={setEditingRoom}
            />
          )}
        </AsyncContent>
      )}
      {canView && menuRoom && (
        <RoomActionSheet
          room={menuRoom}
          transition={menuTransition}
          operating={mode === 'operating'}
          editable={editable}
          deleting={remove.isPending}
          onClose={() => setActionRoomId(null)}
          onEdit={() => setEditingRoom(menuRoom)}
          onDelete={() => void deleteRoom(menuRoom)}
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
