import { SetOutline } from 'antd-mobile-icons';
import type { Room } from '@rental-hub/api-client';
import { isRoomRented } from '../lib/room';
import { formatMoney } from '../lib/format';
import { roomStatusLabels } from '../lib/labels';
import './room-matrix.css';

/** 用紧凑网格展示房号、出租状态和需要关注的维护状态。 */
export default function RoomMatrix({
  rooms,
  opensEditor = false,
  showListingInfo = false,
  onOpen,
}: {
  rooms: Room[];
  opensEditor?: boolean;
  showListingInfo?: boolean;
  onOpen: (room: Room) => void;
}) {
  return (
    <div className="room-matrix" data-listing-info={showListingInfo}>
      {rooms.map((room) => {
        const rented = isRoomRented(room);
        const rentalLabel = rented ? '已出租' : '未出租';
        const statusLabel = showListingInfo
          ? roomStatusLabels[room.status]
          : rentalLabel;
        const maintaining = room.maintenanceStatus === 'MAINTENANCE';
        const rent =
          showListingInfo && room.targetRent != null
            ? formatMoney(room.targetRent)
            : undefined;
        return (
          <button
            key={room.id}
            type="button"
            className="room-cell"
            data-rented={rented}
            data-maintaining={maintaining}
            aria-haspopup={opensEditor ? 'dialog' : undefined}
            aria-label={`${opensEditor ? '编辑' : '查看'}房间 ${room.roomNo}，${statusLabel}${maintaining ? '，维护中' : ''}${rent ? `，目标月租 ${rent}` : ''}`}
            title={maintaining ? '维护中' : undefined}
            onClick={() => onOpen(room)}
          >
            <span className="room-cell-heading">
              <strong>{room.roomNo}</strong>
              {maintaining && <SetOutline aria-hidden="true" />}
            </span>
            <span className="room-cell-status">{statusLabel}</span>
            {rent && <span className="room-cell-rent">{rent}/月</span>}
          </button>
        );
      })}
    </div>
  );
}
