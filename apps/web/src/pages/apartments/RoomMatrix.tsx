import { Link } from 'react-router-dom';
import { SetOutline } from 'antd-mobile-icons';
import type { Room } from '@rental-hub/api-client';
import { isRoomRented } from './room';
import { formatMoney } from '../../lib/format';
import { roomStatusLabels } from '../../lib/labels';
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
        const label = `${actionLabel}房间 ${room.roomNo}，${statusLabel}${maintaining ? '，维护中' : ''}${rent ? `，目标月租 ${rent}` : ''}`;
        const className = [
          roomMatrixStyles.room,
          maintaining
            ? roomMatrixStyles.maintenance
            : rented
              ? roomMatrixStyles.rented
              : '',
        ].join(' ');
        const content = (
          <>
            <span title={maintaining ? '维护中' : undefined}>
              <strong>{room.roomNo}</strong>
              {maintaining && <SetOutline aria-hidden="true" />}
            </span>
            <br />
            <span>{statusLabel}</span>
            {rent && (
              <span>
                <br />
                {rent}/月
              </span>
            )}
          </>
        );
        return action === 'view' ? (
          <Link
            key={room.id}
            to={`/rooms/${room.id}`}
            className={className}
            aria-label={label}
          >
            {content}
          </Link>
        ) : (
          <button
            key={room.id}
            type="button"
            className={className}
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
