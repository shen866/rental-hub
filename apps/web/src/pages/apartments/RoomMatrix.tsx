import { Link } from 'react-router-dom';
import { SetOutline } from 'antd-mobile-icons';
import type { Room } from '@rental-hub/api-client';
import { isRoomRented } from './room';
import { formatMoney } from '../../lib/format';
import { roomStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import roomMatrixStyles from './RoomMatrix.module.css';

/** 用紧凑网格展示房号、出租状态和需要关注的维护状态。 */
export default function RoomMatrix({
  rooms,
  action = 'view',
  showListingInfo = false,
  onOpen,
}: {
  rooms: Room[];
  action?: 'view' | 'edit' | 'select';
  showListingInfo?: boolean;
  onOpen: (room: Room) => void;
}) {
  const actionLabel = { view: '查看', edit: '编辑', select: '选择' }[action];
  return (
    <div
      className={roomMatrixStyles.roomMatrix}
      data-listing-info={showListingInfo}
    >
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
        const label = `${actionLabel}房间 ${room.roomNo}，${statusLabel}${room.hasOpenBooking ? '，已预订' : ''}${maintaining ? '，维护中' : ''}${rent ? `，目标月租 ${rent}` : ''}`;
        const statusColor = mobileStatusColor(
          showListingInfo ? room.status : rented ? 'RENTED' : 'UNRENTED',
        );
        const content = (
          <>
            <strong className={roomMatrixStyles.number}>{room.roomNo}</strong>
            <span
              className={roomMatrixStyles.status}
              style={{ color: statusColor }}
            >
              <span aria-hidden="true" className={roomMatrixStyles.dot} />
              {statusLabel}
            </span>
            {room.hasOpenBooking && (
              <span className={roomMatrixStyles.status}>已预订</span>
            )}
            {maintaining && (
              <span className={roomMatrixStyles.maintenance}>
                <SetOutline aria-hidden="true" />
                维护中
              </span>
            )}
            {rent && (
              <span className={roomMatrixStyles.rent}>
                <small>目标月租</small>
                <b>{rent}</b>
              </span>
            )}
          </>
        );
        return action === 'view' ? (
          <Link
            key={room.id}
            to={`/rooms/${room.id}`}
            className={roomMatrixStyles.room}
            style={{ borderColor: statusColor }}
            aria-label={label}
          >
            {content}
          </Link>
        ) : (
          <button
            key={room.id}
            type="button"
            className={roomMatrixStyles.room}
            style={{ borderColor: statusColor }}
            aria-label={label}
            aria-haspopup="dialog"
            onClick={() => onOpen(room)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
