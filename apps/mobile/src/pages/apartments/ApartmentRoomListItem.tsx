import { Card } from 'antd-mobile';
import { DeleteOutline, EditSOutline, RightOutline } from 'antd-mobile-icons';
import { formatRoomLayout, type Room } from '@rental-hub/api-client';
import EntityCardIcon from '../../components/EntityCardIcon';
import IconActionButton from '../../components/IconActionButton';
import RoomStateTags from '../../components/RoomStateTags';
import { formatMoney, formatPercent } from '../../lib/format';
import './apartment-room-card.css';

/** 紧凑呈现房间资料与单份房态，操作按钮独立于查看入口。 */
export default function ApartmentRoomListItem({
  room,
  evaluating,
  editable,
  deleting,
  onOpen,
  onEdit,
  onDelete,
}: {
  room: Room;
  evaluating: boolean;
  editable: boolean;
  deleting: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <Card className="entity-card apartment-room-card">
      <button
        className="apartment-room-open"
        type="button"
        onClick={onOpen}
        aria-haspopup={evaluating && editable ? 'dialog' : undefined}
        aria-label={`${evaluating && editable ? '编辑' : '查看'}房间 ${room.roomNo}`}
      />
      <div className="apartment-room-layout">
        <div className="apartment-room-summary">
          <div className="apartment-room-heading">
            <h3 className="entity-card-title">
              <EntityCardIcon type="room" />
              {room.roomNo}
            </h3>
            <span>
              {formatRoomLayout(room)} · {room.floor ?? '—'} 层
              {room.area != null && ` · ${room.area} ㎡`}
            </span>
          </div>
          <div className="apartment-room-meta">
            <RoomStateTags room={room} />
            {evaluating ? (
              <span>{room.furnishings?.join('、') || '家具家电待补充'}</span>
            ) : (
              <div className="apartment-room-metrics">
                <span>目标月租 {formatMoney(room.targetRent)}</span>
                <span>分摊 {formatPercent(room.shareRatio)}</span>
              </div>
            )}
          </div>
        </div>
        {editable ? (
          <div className="apartment-room-actions">
            <IconActionButton
              label={`编辑房间 ${room.roomNo}`}
              icon={<EditSOutline />}
              onClick={onEdit}
              disabled={deleting}
            />
            <IconActionButton
              label={`删除房间 ${room.roomNo}`}
              icon={<DeleteOutline />}
              onClick={onDelete}
              color="danger"
              loading={deleting}
            />
          </div>
        ) : (
          <RightOutline className="apartment-room-chevron" aria-hidden="true" />
        )}
      </div>
    </Card>
  );
}
