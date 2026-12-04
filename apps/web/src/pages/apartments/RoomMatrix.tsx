import { CheckOutline } from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import type { Room } from '@rental-hub/api-client';
import { formatMoney } from '../../lib/format';
import { roomStatusLabels } from '../../lib/labels';
import { mobileStatusColor } from '../../lib/status-color';
import { roomFocusStatus } from './room';
import roomMatrixStyles from './RoomMatrix.module.css';

export type MatrixRoom = Pick<
  Room,
  | 'id'
  | 'roomNo'
  | 'floor'
  | 'status'
  | 'targetRent'
  | 'maintenanceStatus'
  | 'hasOpenBooking'
> & {
  detail?: string;
};

export type RoomMatrixProps<T extends MatrixRoom> = {
  rooms: T[];
  action?: 'view' | 'edit' | 'select';
  showListingInfo?: boolean;
  selectedIds?: string[];
  onOpen: (room: NoInfer<T>) => void;
};

/** 用紧凑网格展示房号、出租状态及选择状态。 */
export default function RoomMatrix<T extends MatrixRoom>({
  rooms,
  action = 'view',
  showListingInfo = false,
  selectedIds,
  onOpen,
}: RoomMatrixProps<T>) {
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
        const selected = selectedIds?.includes(room.id);
        const label = `${actionLabel}房间 ${room.roomNo}，${statusLabel}${room.detail ? `，${room.detail}` : ''}${room.hasOpenBooking ? '，已预订' : ''}${maintaining ? '，维护中' : ''}${rent ? `，目标月租 ${rent}` : ''}`;
        const statusColor = mobileStatusColor(room.status);
        const accent = mobileStatusColor(roomFocusStatus(room));
        const content = (
          <>
            <strong className={roomMatrixStyles.number}>
              {room.roomNo}
              {selected && <CheckOutline aria-hidden="true" />}
            </strong>
            {room.detail && (
              <span className={roomMatrixStyles.detail}>{room.detail}</span>
            )}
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
            aria-pressed={selected}
            aria-haspopup={action === 'edit' ? 'dialog' : undefined}
            onClick={() => onOpen(room)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
