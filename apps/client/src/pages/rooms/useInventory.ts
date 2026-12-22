import { allPages } from '../../lib/allPages';
import { useQueries } from '@tanstack/react-query';
import {
  roomsControllerList,
  leasesControllerList,
  visitsControllerList,
  type LeaseListItemResponseDto,
  type VisitDto,
  type Room,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import { money } from '../../lib/money';
import { roomAppearance } from './status';

/** 显式户型优先，兼容历史分项录入的房间。 */
export function roomLayout(room?: Room) {
  if (!room) return '';
  return (
    room.layout ||
    [
      room.bedroomCount != null && room.bedroomCount + '室',
      room.livingRoomCount != null && room.livingRoomCount + '厅',
      room.bathroomCount != null && room.bathroomCount + '卫',
    ]
      .filter(Boolean)
      .join('')
  );
}

export function roomSpec(room?: Room) {
  if (!room) return '';
  return [
    roomLayout(room),
    room.area != null && room.area + '㎡',
    room.direction && '朝' + room.direction,
  ]
    .filter(Boolean)
    .join(' · ');
}

export const monthlyRents = (leases: LeaseListItemResponseDto[]) =>
  new Map(
    leases.map(
      (l) =>
        [
          l.id,
          l.rentAmount / { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[l.rentCycle],
        ] as const,
    ),
  );

/** 只有房间列表需要加载挂牌价、在租月租和待带看状态。 */
export function useInventory(
  buildings: [string, WorkspaceRoomDto[]][],
  list: boolean,
) {
  const { scope, can, label } = useScope();
  const results = useQueries({
    queries: buildings.map(([id]) => ({
      queryKey: [...scope.queryKey, id, 'inventory'],
      enabled: list,
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        const view = can(id, 'lease:view');
        const [rooms, leases, visits]: [
          Room[],
          LeaseListItemResponseDto[],
          VisitDto[],
        ] = await Promise.all([
          allPages((page, pageSize) =>
            roomsControllerList({ page, pageSize }, request),
          ),
          view
            ? allPages((page, pageSize) =>
                leasesControllerList(
                  { activity: 'OCCUPIED', page, pageSize },
                  request,
                ),
              )
            : [],
          view
            ? allPages((page, pageSize) =>
                visitsControllerList({ page, pageSize }, request),
              )
            : [],
        ]);
        return {
          profiles: new Map(rooms.map((r) => [r.id, r])),
          rent: monthlyRents(leases),
          visits: new Set(
            visits.filter((v) => !v.closedAt).map((v) => v.roomId),
          ),
        };
      },
    })),
  });
  const byId = new Map<string, WorkspaceRoomDto>();
  const rows = buildings.flatMap(([apt, rooms], i) =>
    rooms.map((room) => {
      const id = apt + ':' + room.roomId;
      byId.set(id, room);
      const info = results[i].data;
      const detail = info?.profiles.get(room.roomId);
      const day = room.days[0];
      const vacant = day.occupancy === 'VACANT',
        occupied = day.occupancy === 'OCCUPIED';
      const rent = occupied ? info?.rent.get(day.leaseId) : detail?.targetRent;
      return {
        id,
        apt,
        no: room.roomNo,
        floor: room.floor,
        title: label(apt, room.apartmentName) + ' · ' + room.roomNo,
        spec: [room.floor != null && room.floor + ' 层', roomSpec(detail)]
          .filter(Boolean)
          .join(' · '),
        amount: rent != null ? money(rent) : vacant && detail ? '待定价' : '—',
        monthly: rent != null,
        ...roomAppearance(day, info?.visits.has(room.roomId)),
        vacant,
        occupied,
      };
    }),
  );
  return {
    rows,
    byId,
    failed: list ? results.find((r) => r.error) : undefined,
  };
}
