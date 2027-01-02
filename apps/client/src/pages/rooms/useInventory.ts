import { useQueries } from '@tanstack/react-query';
import {
  bookingsControllerList,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { allPages } from '../../lib/allPages';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import { useRoomProfiles } from './useRoomProfiles';
import { roomAppearance } from './status';
import { roomLayout, roomSpec } from './roomFacts';

/** 速览和日历按需加载筛选资料，预订金额仅在已授权的列表中读取。 */
export function useInventory(
  buildings: [string, WorkspaceRoomDto[]][],
  list: boolean,
  profiles: boolean,
) {
  const { scope, can, label } = useScope();
  const results = useRoomProfiles(
    buildings.map(([id]) => id),
    list || profiles,
  );
  const booked = list
    ? buildings.filter(
        ([id, rooms]) =>
          can(id, 'room:view') &&
          (can(id, 'lease:view') || can(id, 'lease:manage')) &&
          rooms.some((r) => r.days[0].booking === 'RESERVED'),
      )
    : [];
  const bookings = useQueries({
    queries: booked.map(([id]) => ({
      queryKey: [...scope.queryKey, id, 'inventory-bookings'],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        const items = await allPages((page, pageSize) =>
          bookingsControllerList({ page, pageSize, status: 'OPEN' }, request),
        );
        return new Map(items.map((b) => [b.id, b]));
      },
    })),
  });
  const byApartment = new Map(booked.map(([id], i) => [id, bookings[i].data]));
  const byId = new Map<string, WorkspaceRoomDto>();
  const rows = buildings.flatMap(([apt, rooms], i) =>
    rooms.map((room) => {
      const id = apt + ':' + room.roomId;
      byId.set(id, room);
      const info = results[i].data;
      const detail = info?.rooms.get(room.roomId);
      const day = room.days[0];
      const vacant = day.occupancy === 'VACANT',
        occupied = day.occupancy === 'OCCUPIED';
      const rent = detail?.targetRent ?? info?.rents.get(day.leaseId);
      const booking = byApartment.get(apt)?.get(day.bookingId);
      const reservation = booking?.roomId === room.roomId ? booking : undefined;
      const appearance = roomAppearance(day);
      return {
        id,
        apt,
        no: room.roomNo,
        floor: room.floor,
        apartment: label(apt, room.apartmentName),
        spec: [room.floor != null && room.floor + ' 层', roomSpec(detail)]
          .filter(Boolean)
          .join(' · '),
        amount: rent != null ? money(rent) : vacant && detail ? '待定价' : '—',
        monthly: rent != null,
        ...appearance,
        rent,
        layout: roomLayout(detail),
        area: detail?.area,
        direction: detail?.direction,
        available:
          appearance.tone === 'vacant' &&
          day.signing === 'DIRECT' &&
          day.booking === 'NONE',
        reserved: day.booking === 'RESERVED',
        arrival: reservation?.checkInDate,
        schedule:
          appearance.tone === 'leaving' && day.planDate
            ? '计划退房 ' + day.planDate
            : reservation &&
              [
                reservation.checkInDate &&
                  '预计入住 ' + reservation.checkInDate,
                reservation.depositAmount != null
                  ? '定金 ' + money(reservation.depositAmount)
                  : reservation.withoutDeposit && '无定金',
              ]
                .filter(Boolean)
                .join(' · '),
        vacant,
        occupied,
      };
    }),
  );
  return {
    rows,
    byId,
    pending: (list || profiles) && results.some((r) => r.isPending),
    failed:
      list || profiles
        ? (results.find((r) => r.error) ?? bookings.find((r) => r.error))
        : undefined,
  };
}
