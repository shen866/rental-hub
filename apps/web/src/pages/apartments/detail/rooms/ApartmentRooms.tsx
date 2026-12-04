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
import apartmentStyles from './ApartmentRooms.module.css';
import layoutStyles from '../../../../styles/layout.module.css';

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
        className={`${layoutStyles.detailListToolbar} ${apartmentStyles.apartmentRoomsToolbar}`}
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
        <span className={apartmentStyles.apartmentRoomCount}>
          {canView ? `共 ${query.data?.data.total ?? rooms.length} 间` : '房间'}
        </span>
        <div className={apartmentStyles.apartmentRoomBatchAction}>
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
        <p className={layoutStyles.emptyHint}>当前账号没有查看房间的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!rooms.length}
          onRetry={() => void query.refetch()}
        >
          {view === 'list' ? (
            <div className={layoutStyles.entityList}>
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
              className={layoutStyles.entityList}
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
