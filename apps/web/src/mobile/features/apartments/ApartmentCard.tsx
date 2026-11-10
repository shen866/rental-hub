import { Button, ProgressBar } from 'antd-mobile';
import { RightOutline } from 'antd-mobile-icons';
import type { Apartment, Bill } from '@rental-hub/api-client';
import { money } from '../../lib/format';
import { Status } from '../../components/UI';
import { apartmentStatusText } from './apartmentStatus';

export default function ApartmentCard({
  apartment,
  bills,
  onClick,
}: {
  apartment: Apartment;
  bills: Bill[];
  onClick: () => void;
}) {
  const rooms = apartment.rooms;
  const occupied = rooms.filter((room) => room.status === 'OCCUPIED').length;
  const vacant = rooms.filter((room) => room.status === 'VACANT').length;
  const occupancy = rooms.length
    ? Math.round((occupied / rooms.length) * 100)
    : 0;
  const month = new Date().toISOString().slice(0, 7);
  const revenue = bills
    .filter(
      (bill) =>
        bill.lease.room.apartmentId === apartment.id &&
        bill.billingDate.slice(0, 7) === month,
    )
    .reduce((total, bill) => total + bill.paidAmount, 0);
  const rentedRooms = rooms.filter(
    (room) => room.status === 'OCCUPIED' && room.targetRent,
  );
  const averageRent = rentedRooms.length
    ? rentedRooms.reduce((total, room) => total + (room.targetRent ?? 0), 0) /
      rentedRooms.length
    : 0;

  return (
    <Button fill="none" className="apartment-card" onClick={onClick}>
      <span className="apartment-card-head">
        <span className="apartment-logo">{apartment.name.slice(0, 1)}</span>
        <span className="apartment-card-title">
          <span>
            <strong>{apartment.name}</strong>
            <Status>{apartmentStatusText(apartment.status)}</Status>
          </span>
          <small>
            {apartment.address}
            {apartment.floors ? ` · ${apartment.floors} 层` : ''}
          </small>
        </span>
        <RightOutline />
      </span>
      <span className="apartment-card-metrics">
        <span>
          <strong>{rooms.length}</strong>
          <small>总房间</small>
        </span>
        <span>
          <strong className="success-text">{occupied}</strong>
          <small>在租</small>
        </span>
        <span>
          <strong className="warning-text">{vacant}</strong>
          <small>空置</small>
        </span>
        <span>
          <strong>{money(revenue)}</strong>
          <small>本月实收</small>
        </span>
      </span>
      <span className="apartment-occupancy">
        <ProgressBar percent={occupancy} />
        <span>
          <small>出租率 {occupancy}%</small>
          <small>挂牌均价 {money(averageRent)}/月</small>
        </span>
      </span>
    </Button>
  );
}
