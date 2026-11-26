import { hasPermission } from '../../lib/permissions';
import { useAuth } from '../../auth/AuthContext';
import ActionButton from '../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
import { Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useRoomsControllerList,
  useRoomsControllerRemove,
  type Room,
} from '@rental-hub/api-client';
import PageHeader from '../../components/PageHeader';
import AsyncContent from '../../components/AsyncContent';
import RoomMatrixFloors from '../../components/RoomMatrixFloors';
import ViewSwitch from '../../components/ViewSwitch';
import { getErrorMessage } from '../../lib/format';
import { compareRoomsByFloorAndNumber } from '../../lib/room';
import ApartmentRoomListItem from './ApartmentRoomListItem';
import RoomEditPopup from './RoomEditPopup';
import BatchRoomsEditor from './BatchRoomsEditor';
import apartmentStyles from './apartment-detail.module.css';
import layoutStyles from '../../styles/layout.module.css';

type ApartmentRoomMode = 'operating' | 'evaluating' | 'terminated';

/** 按公寓阶段展示紧凑房间列表或速览，并保留资料编辑与删除约束。 */
export default function ApartmentRooms({
  apartmentId,
  mode,
  onChanged,
  canView,
  canManage,
  workflow,
}: {
  apartmentId: string;
  mode: ApartmentRoomMode;
  onChanged: () => void;
  canView: boolean;
  canManage: boolean;
  workflow?: { back: string; close: () => void };
}) {
  const navigate = useNavigate();
  const [view, setView] = useState<'list' | 'matrix'>('list');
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
  const evaluating = mode === 'evaluating';
  const editable =
    hasPermission(useAuth().user, 'room:edit') && mode !== 'terminated';
  const selectRoom = (room: Room) => {
    if (evaluating && canManage) {
      setEditingRoom(room);
      return;
    }
    void navigate(`/rooms/${room.id}`);
  };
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
  if (workflow) {
    const header = (
      <PageHeader
        title="批量添加房间"
        back={workflow.back}
        onBack={workflow.close}
      />
    );
    if (!canView || !editable || !canManage)
      return (
        <>
          {header}
          <p className={layoutStyles.emptyHint}>
            当前公寓或账号无法批量添加房间。
          </p>
        </>
      );
    if (query.isLoading || query.isError)
      return (
        <>
          {header}
          <AsyncContent
            loading={query.isLoading}
            error={query.error}
            onRetry={() => void query.refetch()}
          >
            {null}
          </AsyncContent>
        </>
      );
    return (
      <BatchRoomsEditor
        apartmentId={apartmentId}
        existingRooms={rooms}
        back={workflow.back}
        onClose={workflow.close}
        onSaved={handleSaved}
      />
    );
  }

  return (
    <>
      <div
        className={`${layoutStyles.detailListToolbar} ${apartmentStyles.apartmentRoomsToolbar}`}
      >
        <ViewSwitch<typeof view>
          label="房间显示方式"
          value={view}
          onChange={setView}
          options={[
            { value: 'list', label: '列表' },
            { value: 'matrix', label: '速览' },
          ]}
        />
        <span className={apartmentStyles.apartmentRoomCount}>
          {canView ? `共 ${query.data?.data.total ?? rooms.length} 间` : '房间'}
        </span>
        <div className={apartmentStyles.apartmentRoomBatchAction}>
          {editable && canManage && (
            <ActionButton
              icon={<AddOutline />}
              size="small"
              color="primary"
              fill="outline"
              disabled={query.isLoading || query.isError || !canView}
              onClick={() =>
                void navigate(`/apartments/${apartmentId}/rooms/batch`, {
                  state: 'apartment-detail',
                })
              }
            >
              批量添加
            </ActionButton>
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
                  editable={editable}
                  canDelete={canManage}
                  deleting={remove.isPending}
                  onOpen={() => selectRoom(room)}
                  onEdit={() => setEditingRoom(room)}
                  onDelete={() => void deleteRoom(room)}
                />
              ))}
            </div>
          ) : (
            <RoomMatrixFloors
              className={layoutStyles.entityList}
              rooms={rooms}
              action={evaluating && editable ? 'edit' : 'view'}
              onOpen={selectRoom}
            />
          )}
        </AsyncContent>
      )}
      {canView && (
        <RoomEditPopup
          room={editingRoom}
          hardwareOnly={evaluating || !canManage}
          onClose={() => setEditingRoom(null)}
          onSaved={handleSaved}
        />
      )}
    </>
  );
}
