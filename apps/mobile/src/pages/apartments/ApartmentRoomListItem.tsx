import { DeleteOutline, EditSOutline } from 'antd-mobile-icons';
import type { Room } from '@rental-hub/api-client';
import IconActionButton from '../../components/IconActionButton';
import RoomStateTags from '../../components/RoomStateTags';
import { formatMoney, formatPercent } from '../../lib/format';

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
    <article className="apartment-room-list-item">
      <button
        type="button"
        className="apartment-room-open"
        onClick={onOpen}
        aria-label={`${evaluating && editable ? '编辑' : '查看'}房间 ${room.roomNo}`}
      >
        <div className="apartment-room-title">
          <strong>{room.roomNo}</strong>
          <span>{room.layout}</span>
        </div>
        <p className="apartment-room-location">
          {room.floor ?? '—'} 层{room.area != null ? ` · ${room.area} ㎡` : ''}
        </p>
        <div className="apartment-room-status">
          <RoomStateTags room={room} />
        </div>
        <p className="apartment-room-metrics">
          {evaluating ? (
            room.furnishings?.join('、') || '家具家电待补充'
          ) : (
            <>
              <span>目标 {formatMoney(room.targetRent)}/月</span>
              <span>分摊 {formatPercent(room.shareRatio)}</span>
            </>
          )}
        </p>
      </button>
      {editable && (
        <div className="apartment-room-item-actions">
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
      )}
    </article>
  );
}
