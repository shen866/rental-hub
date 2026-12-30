import type { Booking, Room, WorkspaceRoomDto } from '@rental-hub/api-client';
import { shiftDay } from '../../components/ui';
import { roomLayout } from '../rooms/roomFacts';
import { roomCaption } from '../../components/business/Picker/roomSelection';
import { visitSummary } from './viewing';
import {
  localTime,
  type Lead,
  type ProspectRow,
} from './prospect/prospectData';

const upcomingDays = 7;
type Inventory = {
  rooms: Map<string, Room>;
  rents: Map<string, number>;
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
  leads: Lead[] | undefined,
  byApt: boolean,
  today: string,
) {
  const entries: {
    row: Lead | ProspectRow;
    apartment: string;
    title: string;
    person: Pick<Booking, 'id' | 'contactName'>;
    date: string;
    time: string;
    rent?: string;
  }[] = leads
    ? leads.map((row) => ({
        row,
        apartment: row.visit.region || '区域不限',
        title: visitSummary(row.visit),
        person: row.visit,
        date: localTime(row.visit.startsAt).slice(0, 10),
        time: localTime(row.visit.startsAt).slice(11),
        rent: undefined,
      }))
    : units.flatMap((u) =>
        u.bookings.map((booking) => ({
          row: { ...u, booking },
          apartment: u.apartment,
          title: roomCaption(u.apartment, u.room),
          person: booking,
          date: booking.checkInDate,
          time: '预计入住',
          rent: u.rent == null ? undefined : u.price,
        })),
      );
  return entries
    .map((entry) => {
      const { date } = entry;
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
      return { ...entry, key: byApt ? entry.apartment : caption };
    })
    .sort(
      (a, b) =>
        (byApt ? a.key.localeCompare(b.key, 'zh-CN') : 0) ||
        (a.date + a.time).localeCompare(b.date + b.time),
    );
}
