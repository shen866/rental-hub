import { Button } from 'antd-mobile';
import type { Bill, Lease } from '@rental-hub/api-client';
import { leaseStatus, outstanding } from '../../data/RentalDataContext';
import { date, money } from '../../lib/format';
import { Status } from '../../components/UI';
import { roomStatusText, type RoomRecord } from './RoomMatrix';

const cycleText = {
  MONTHLY: '月付',
  QUARTERLY: '季付',
  YEARLY: '年付',
} as const;

export default function RoomListItem({
  room,
  lease,
  bill,
  onClick,
}: {
  room: RoomRecord;
  lease?: Lease;
  bill?: Bill;
  onClick: () => void;
}) {
  const overdue =
    bill &&
    outstanding(bill) > 0 &&
    bill.dueDate &&
    new Date(bill.dueDate) < new Date();
  const status = overdue
    ? '已逾期'
    : lease
      ? leaseStatus(lease)
      : roomStatusText(room);
  return (
    <Button
      fill="none"
      className="room-list-item"
      aria-label={`查看房间 ${room.roomNo} 详情`}
      onClick={onClick}
    >
      <span
        className={`room-number ${overdue ? 'expiring' : lease ? 'rented' : 'empty'}`}
      >
        {room.roomNo}
        <small>{room.floor ? `${room.floor}F` : '—'}</small>
      </span>
      <span className="room-list-copy">
        <span>
          <strong>
            {lease?.tenant.name ??
              (room.status === 'VACANT' ? '空置' : room.layout)}
          </strong>
          <Status>{status}</Status>
        </span>
        <small>
          {lease
            ? `租期 ${date(lease.startDate)} ~ ${date(lease.endDate)} · ${cycleText[lease.rentCycle]}`
            : `挂牌价 ${money(room.targetRent ?? 0)}/月${room.area ? ` · ${room.area}㎡` : ''}`}
        </small>
      </span>
      <span className="room-list-price">
        <strong className={overdue ? 'danger-text' : ''}>
          {money(
            overdue
              ? outstanding(bill)
              : (lease?.rentAmount ?? room.targetRent ?? 0),
          )}
        </strong>
        <small>{overdue ? '待收金额' : '月租金'}</small>
      </span>
    </Button>
  );
}
