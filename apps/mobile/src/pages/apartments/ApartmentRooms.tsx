import { Button, Tabs } from 'antd-mobile';
import { EditSOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRoomsControllerList, type Room } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import DescriptionList from '../../components/DescriptionList';
import EntityCard from '../../components/EntityCard';
import Section from '../../components/Section';
import StatusTag from '../../components/StatusTag';
import { roomStatusLabels } from '../../lib/labels';
import { formatMoney, formatPercent } from '../../lib/format';
import RoomEditPopup from './RoomEditPopup';

type ApartmentRoomMode = 'operating' | 'preparing' | 'evaluating';

/** 按公寓阶段展示房间，并区分详情跳转与硬件资料编辑。 */
export default function ApartmentRooms({
  apartmentId,
  mode,
  onChanged,
}: {
  apartmentId: string;
  mode: ApartmentRoomMode;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const query = useRoomsControllerList({ apartmentId, pageSize: 1000 });
  const rooms = query.data?.data.items ?? [];
  const evaluating = mode === 'evaluating';
  const editable = mode !== 'operating';

  const selectRoom = (room: Room) => {
    if (evaluating) {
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
    <Section title={`房间列表 · ${rooms.length} 间`}>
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
      <RoomEditPopup
        room={editingRoom}
        hardwareOnly={evaluating}
        onClose={() => setEditingRoom(null)}
        onSaved={handleSaved}
      />
    </Section>
  );
}
