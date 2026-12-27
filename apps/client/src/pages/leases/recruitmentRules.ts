import type {
  Booking,
  Room,
  VisitDto,
  WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { shiftDay } from '../../components/ui';
import { roomLayout } from '../rooms/roomFacts';
import { localTime, type ProspectRow } from './prospect/prospectData';

const upcomingDays = 7;
type Inventory = {
  rooms: Map<string, Room>;
  rents: Map<string, number>;
  visits: Map<string, VisitDto[]>;
  bookings: Map<string, Booking[]>;
};
export type RecruitUnit = ReturnType<typeof recruitUnit>;
export function recruitUnit(
  room: WorkspaceRoomDto,
  info: Inventory,
  today: string,
  id: string,
  apartment: string,
) {
  const profile = info.rooms.get(room.roomId);
  const day = room.days[0];
  const rent = profile?.targetRent ?? info.rents.get(day.leaseId);

  const checkout = ['CHECKOUT', 'TRANSFER_OUT', 'HANDOVER'].includes(day.plan)
    ? day.planDate
    : undefined;
  const expires = day.endDate;
  const vacant = day.signing === 'DIRECT';
  const planned =
    day.occupancy === 'OCCUPIED' &&
    !!(
      checkout ||
      (expires && expires >= today && expires <= shiftDay(today, upcomingDays))
    );
  return {
    id: id + ':' + room.roomId,
    no: room.roomNo,
    room,
    profile,
    apartmentId: id,
    apartment,
    floor: String(room.floor ?? '未分层'),
    planned,
    vacant,
    checkout,
    expires,
    layout: roomLayout(profile),
    direction: profile?.direction,
    area: profile?.area,
    rent,
    price: rent != null ? '¥' + rent.toLocaleString('zh-CN') : '待定价',
    visits: info.visits.get(room.roomId) ?? [],
    bookings: info.bookings.get(room.roomId) ?? [],
  };
}

export function availableForViewing(units: RecruitUnit[]) {
  return units.filter((u) => {
    const d = u.room.days[0];
    return (
      d.operation === 'OPERATING' &&
      d.maintenance === 'NONE' &&
      d.booking === 'NONE' &&
      (u.vacant || u.planned)
    );
  });
}
export function buildSchedule(
  units: RecruitUnit[],
  visit: boolean,
  byApt: boolean,
  today: string,
) {
  return units
    .flatMap((u) => {
      const entries: ProspectRow[] = visit
        ? u.visits.map((visit) => ({ ...u, visit }))
        : u.bookings.map((booking) => ({ ...u, booking }));
      return entries.map((row) => {
        const date = row.visit
          ? localTime(row.visit.startsAt).slice(0, 10)
          : row.booking.checkInDate;
        const time = row.visit
          ? localTime(row.visit.startsAt).slice(11)
          : '预计入住';
        const caption = !date
          ? '日期待定'
          : (date === today
              ? '今天 · '
              : date === shiftDay(today, 1)
                ? '明天 · '
                : '') +
            (date.slice(0, 4) === today.slice(0, 4)
              ? ''
              : date.slice(0, 4) + '年') +
            Number(date.slice(5, 7)) +
            '月' +
            Number(date.slice(8)) +
            '日';
        return {
          row,
          u,
          date,
          time,
          person: row.visit ?? row.booking,
          key: byApt ? u.apartment : caption,
        };
      });
    })
    .sort(
      (a, b) =>
        (byApt ? a.key.localeCompare(b.key, 'zh-CN') : 0) ||
        (a.date + a.time).localeCompare(b.date + b.time),
    );
}
