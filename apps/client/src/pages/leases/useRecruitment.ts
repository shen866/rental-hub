import {
  bookingsControllerList,
  leasesControllerList,
  roomsControllerList,
  type Booking,
} from '@rental-hub/api-client';
import { today as localToday } from '../../lib/today';
import { useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { allPages } from '../../lib/allPages';
import { monthlyRents } from '../rooms/roomFacts';
import { useRooms } from '../rooms/useRooms';
import { recruitUnit } from './recruitmentRules';

export function useRecruitment(
  mode: 'visits' | 'matching' | 'inventory' = 'inventory',
) {
  const { scope, can, label } = useScope();
  const matching = mode === 'matching';
  const enabled = mode !== 'visits';
  const { last, byApartment, error, loading } = useRooms(enabled);
  const groups = enabled ? Array.from(byApartment) : [];
  function canReadBookings(id: string) {
    return (
      can(id, 'room:view') && (can(id, 'lease:view') || can(id, 'lease:manage'))
    );
  }
  const queries = useQueries({
    queries: groups.map(([id]) => ({
      queryKey: [...scope.queryKey, id, matching ? 'matching' : 'recruitment'],
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const request = { ...(await scope.enter(id)).request, signal };
        const rooms = await allPages((page, pageSize) =>
          roomsControllerList({ page, pageSize }, request),
        );
        const leases =
          can(id, 'lease:view') && rooms.some((r) => r.targetRent == null)
            ? await allPages((page, pageSize) =>
                leasesControllerList(
                  { activity: 'OCCUPIED', page, pageSize },
                  request,
                ),
              )
            : [];
        const bookings: Booking[] =
          !matching && canReadBookings(id)
            ? await allPages((page, pageSize) =>
                bookingsControllerList(
                  { page, pageSize, status: 'OPEN' },
                  request,
                ),
              )
            : [];
        return {
          rents: monthlyRents(leases),
          rooms: new Map(rooms.map((r) => [r.id, r])),
          bookings: Map.groupBy(bookings, (b) => b.roomId),
        };
      },
    })),
  });
  const failed = queries.find((r) => r.error);
  const incomplete = !!(error || last?.partial || failed);
  const pending = !last || loading || queries.some((q) => !q.data);
  if (enabled && (incomplete || pending))
    return {
      status: 'waiting' as const,
      incomplete,
      error: error ?? failed?.error,
    };
  const today = last?.businessDay ?? localToday();
  const units = groups.flatMap(([id, rooms], i) =>
    rooms.map((room) => {
      const info = queries[i].data;
      return recruitUnit(room, info, today, id, label(id, room.apartmentName));
    }),
  );
  return {
    status: 'ready' as const,
    today,
    units,

    hasRoomsAccess: (last?.scopeCount ?? 0) > 0,
    hasBookingAccess: scope.apartments.some((a) =>
      canReadBookings(a.apartmentId),
    ),
  };
}
