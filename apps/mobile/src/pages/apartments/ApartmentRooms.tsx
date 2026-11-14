import { Button, Dialog, Tabs, Toast } from 'antd-mobile';
import { EditSOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useRoomsControllerList,
  useRoomsControllerRemove,
  type Room,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { roomStatusLabels } from '../../lib/labels';
import { formatMoney, formatPercent } from '../../lib/format';
import RoomEditPopup from './RoomEditPopup';
import BatchRoomsPopup from './BatchRoomsPopup';
import { getErrorMessage } from '../../lib/format';

type ApartmentRoomMode =
  'operating' | 'preparing' | 'evaluating' | 'terminated';

/** 按公寓阶段展示房间，并区分详情跳转与硬件资料编辑。 */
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
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [addingRooms, setAddingRooms] = useState(false);
  const query = useRoomsControllerList(
    { apartmentId, pageSize: 1000 },
    { query: { enabled: canView } },
  );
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
  const handleSaved = () => {
    void query.refetch();
    onChanged();
  };

  return (
    <Section title={canView ? `房间列表 · ${rooms.length} 间` : '房间列表'}>
      {!canView ? (
        <p className="empty-hint">当前账号没有查看房间的权限。</p>
      ) : (
        <AsyncContent
          loading={query.isLoading}
          error={query.error}
          empty={!rooms.length}
          onRetry={() => void query.refetch()}
        >
          <Tabs className="mobile-tabs">
            <Tabs.Tab title="列表" key="list">
              <div>
                {rooms.map((room) => (
                  <EntityCard
                    key={room.id}
                    title={`${room.roomNo} · ${room.layout}`}
                    subtitle={`${room.floor ?? '—'} 层${room.area ? ` · ${room.area}㎡` : ''}`}
                    status={
                      !evaluating && (
                        <StatusTag
                          status={room.status}
                          label={roomStatusLabels[room.status]}
                        />
                      )
                    }
                    onClick={() => selectRoom(room)}
                    ariaLabel={`${evaluating ? '编辑' : '查看'}房间${room.roomNo}`}
                  >
                    {evaluating ? (
                      <DescriptionList
                        items={[
                          {
                            label: '面积',
                            value: room.area ? `${room.area}㎡` : '—',
                          },
                          { label: '楼层', value: room.floor ?? '—' },
                          {
                            label: '家具家电',
                            value: room.furnishings?.join('、') || '—',
                          },
                        ]}
                      />
                    ) : (
                      <>
                        <div className="entity-metrics">
                          <div className="metric">
                            <span className="metric-label">目标租金</span>
                            <strong className="metric-value">
                              {formatMoney(room.targetRent)}
                            </strong>
                          </div>
                          <div className="metric">
                            <span className="metric-label">分摊比例</span>
                            <strong className="metric-value">
                              {formatPercent(room.shareRatio)}
                            </strong>
                          </div>
                          <div className="metric">
                            <span className="metric-label">当前房态</span>
                            <strong className="metric-value">
                              {roomStatusLabels[room.status]}
                            </strong>
                          </div>
                        </div>
                        {editable && (
                          <div className="room-card-actions">
                            <Button
                              size="small"
                              color="primary"
                              fill="none"
                              onClick={(event) => {
                                event.stopPropagation();
                                setEditingRoom(room);
                              }}
                            >
                              <EditSOutline /> 编辑房间
                            </Button>
                            <Button
                              size="small"
                              color="danger"
                              fill="none"
                              loading={remove.isPending}
                              disabled={remove.isPending}
                              onClick={async (event) => {
                                event.stopPropagation();
                                if (
                                  await Dialog.confirm({
                                    content:
                                      '确认删除该房间？存在待首款或生效租约时，后端会拒绝删除。',
                                  })
                                )
                                  remove.mutate({ id: room.id });
                              }}
                            >
                              删除房间
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </EntityCard>
                ))}
              </div>
            </Tabs.Tab>
            <Tabs.Tab title="速览" key="matrix">
              <div className="room-matrix">
                {rooms.map((room) => (
                  <button
                    key={room.id}
                    className={`room-cell ${evaluating ? '' : room.status}`}
                    onClick={() => selectRoom(room)}
                    aria-label={
                      evaluating
                        ? `编辑${room.roomNo}，${room.layout}`
                        : `查看${room.roomNo}，${roomStatusLabels[room.status]}`
                    }
                  >
                    <strong>{room.roomNo}</strong>
                    <div className="metric-label">
                      {evaluating ? room.layout : roomStatusLabels[room.status]}
                    </div>
                  </button>
                ))}
              </div>
            </Tabs.Tab>
          </Tabs>
        </AsyncContent>
      )}
      {mode !== 'terminated' && canManage && (
        <Button block color="primary" onClick={() => setAddingRooms(true)}>
          批量建房间
        </Button>
      )}
      {canView && (
        <RoomEditPopup
          room={editingRoom}
          hardwareOnly={evaluating}
          onClose={() => setEditingRoom(null)}
          onSaved={handleSaved}
        />
      )}
      <BatchRoomsPopup
        apartmentId={apartmentId}
        visible={addingRooms}
        onClose={() => setAddingRooms(false)}
        onSaved={handleSaved}
      />
    </Section>
  );
}
