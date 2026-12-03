import { Link } from 'react-router-dom';
import type { Room } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import { roomStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import { roomFocusStatus } from './room';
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
        const statusLabel = roomStatusLabels[room.status];
        const maintaining = room.maintenanceStatus === 'MAINTENANCE';
        const rent =
          showListingInfo && room.targetRent != null
            ? formatMoney(room.targetRent)
            : undefined;
        const label = `${actionLabel}房间 ${room.roomNo}，${statusLabel}${room.hasOpenBooking ? '，已预订' : ''}${maintaining ? '，维护中' : ''}${rent ? `，目标月租 ${rent}` : ''}`;
        const statusColor = mobileStatusColor(room.status);
        const accent = mobileStatusColor(roomFocusStatus(room));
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
              <span
                className={roomMatrixStyles.status}
                style={{ color: mobileStatusColor('BOOKED') }}
              >
                <span aria-hidden="true" className={roomMatrixStyles.dot} />
                已预订
              </span>
            )}
            {maintaining && (
              <span
                className={roomMatrixStyles.status}
                style={{ color: mobileStatusColor('MAINTENANCE') }}
              >
                <span aria-hidden="true" className={roomMatrixStyles.dot} />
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
            style={{ color: accent }}
            aria-label={label}
          >
            {content}
          </Link>
        ) : (
          <button
            key={room.id}
            type="button"
            className={roomMatrixStyles.room}
            style={{ color: accent }}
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
