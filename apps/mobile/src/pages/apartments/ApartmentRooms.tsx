import { Button, Card, Dialog, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useRoomsControllerList,
  useRoomsControllerRemove,
  type Room,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import RoomStateTags from '../../components/RoomStateTags';
import { getErrorMessage } from '../../lib/format';
import ApartmentRoomListItem from './ApartmentRoomListItem';
import RoomEditPopup from './RoomEditPopup';
import BatchRoomsPopup from './BatchRoomsPopup';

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
  const [view, setView] = useState<'list' | 'matrix'>('list');
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [addingRooms, setAddingRooms] = useState(false);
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
  const rooms = query.data?.data.items ?? [];
  const evaluating = mode === 'evaluating';
  const editable = mode !== 'terminated' && canManage;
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
  return (
    <Card className="section-card apartment-rooms-section">
      <div className="apartment-rooms-toolbar">
        <div
          className="apartment-room-view-switch"
          role="group"
          aria-label="房间显示方式"
        >
          <Button
            size="small"
            fill={view === 'list' ? 'solid' : 'none'}
            color={view === 'list' ? 'primary' : 'default'}
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            列表
          </Button>
          <Button
            size="small"
            fill={view === 'matrix' ? 'solid' : 'none'}
            color={view === 'matrix' ? 'primary' : 'default'}
            aria-pressed={view === 'matrix'}
            onClick={() => setView('matrix')}
          >
            速览
          </Button>
        </div>
        <span className="apartment-room-count">
          {canView ? `共 ${query.data?.data.total ?? rooms.length} 间` : '房间'}
        </span>
        <div className="apartment-room-batch-action">
          {editable && (
            <Button
              size="small"
              color="primary"
              fill="none"
              disabled={query.isLoading || query.isError || !canView}
              onClick={() => setAddingRooms(true)}
            >
              批量建房间
            </Button>
          )}
        </div>
      </div>
      {!canView ? (
        <p className="empty-hint">当前账号没有查看房间的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!rooms.length}
          onRetry={() => void query.refetch()}
        >
          {view === 'list' ? (
            <div className="apartment-room-list">
              {rooms.map((room) => (
                <ApartmentRoomListItem
                  key={room.id}
                  room={room}
                  evaluating={evaluating}
                  editable={editable}
                  deleting={remove.isPending}
                  onOpen={() => selectRoom(room)}
                  onEdit={() => setEditingRoom(room)}
                  onDelete={() => void deleteRoom(room)}
                />
              ))}
            </div>
          ) : (
            <div className="room-matrix">
              {rooms.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  className={`room-cell ${evaluating ? '' : room.status}`}
                  onClick={() => selectRoom(room)}
                  aria-label={
                    evaluating
                      ? `编辑${room.roomNo}，${room.layout}`
                      : `查看${room.roomNo}，${room.rentalStatus === 'RENTED' ? '已出租' : '未出租'}`
                  }
                >
                  <strong>{room.roomNo}</strong>
                  <div className="metric-label">
                    <RoomStateTags room={room} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </AsyncContent>
      )}
      {canView && (
        <RoomEditPopup
          room={editingRoom}
          hardwareOnly={evaluating}
          onClose={() => setEditingRoom(null)}
          onSaved={handleSaved}
        />
      )}
      {addingRooms && (
        <BatchRoomsPopup
          apartmentId={apartmentId}
          visible={addingRooms}
          existingRooms={rooms}
          onClose={() => setAddingRooms(false)}
          onSaved={handleSaved}
        />
      )}
    </Card>
  );
}
