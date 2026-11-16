import { SetOutline } from 'antd-mobile-icons';
import type { Room } from '@rental-hub/api-client';
import { isRoomRented } from '../../lib/room';

/** 用紧凑网格展示房号、出租状态和需要关注的维护状态。 */
export default function ApartmentRoomOverview({
  rooms,
  opensEditor,
  onOpen,
}: {
  rooms: Room[];
  opensEditor: boolean;
  onOpen: (room: Room) => void;
}) {
  return (
    <div className="room-matrix">
      {rooms.map((room) => {
        const rented = isRoomRented(room);
        const rentalLabel = rented ? '已出租' : '未出租';
        const maintaining = room.maintenanceStatus === 'MAINTENANCE';
        return (
          <button
            key={room.id}
            type="button"
            className="room-cell"
            data-rented={rented}
            data-maintaining={maintaining}
            aria-haspopup={opensEditor ? 'dialog' : undefined}
            aria-label={`${opensEditor ? '编辑' : '查看'}房间 ${room.roomNo}，${rentalLabel}${maintaining ? '，维护中' : ''}`}
            title={maintaining ? '维护中' : undefined}
            onClick={() => onOpen(room)}
          >
            <span className="room-cell-heading">
              <strong>{room.roomNo}</strong>
              {maintaining && <SetOutline aria-hidden="true" />}
            </span>
            <span className="room-cell-status">{rentalLabel}</span>
          </button>
        );
      })}
    </div>
  );
}
