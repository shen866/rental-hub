import {
  bookingsControllerList,
  leasesControllerList,
  roomsControllerList,
  visitsControllerList,
  type Booking,
  type VisitDto,
} from '@rental-hub/api-client';
import { useQueries } from '@tanstack/react-query';
import { useScope } from '../../auth/useScope';
import { allPages } from '../../lib/allPages';
import { monthlyRents } from '../rooms/roomFacts';
import { useRooms } from '../rooms/useRooms';
import { recruitUnit } from './recruitmentRules';

export function useRecruitment() {
  const { scope, can, label } = useScope();
  const { last, byApartment, error, loading } = useRooms();
  const groups = Array.from(byApartment);
  function canReadSchedule(id: string, visit: boolean) {
    return (
      can(id, 'room:view') &&
      (can(id, 'lease:view') || (!visit && can(id, 'lease:manage')))
    );
  }
  const queries = useQueries({
    queries: groups.map(([id]) => ({
      queryKey: [...scope.queryKey, id, 'recruitment'],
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
        const visits: VisitDto[] = canReadSchedule(id, true)
          ? await allPages((page, pageSize) =>
              visitsControllerList({ page, pageSize }, request),
            )
          : [];
        const bookings: Booking[] = canReadSchedule(id, false)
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
          visits: Map.groupBy(
            visits.filter((v) => !v.closedAt),
            (v) => v.roomId,
          ),
          bookings: Map.groupBy(bookings, (b) => b.roomId),
        };
      },
    })),
  });
  const failed = queries.find((r) => r.error);
  const incomplete = !!(error || last?.partial || failed);
  const pending = !last || loading || queries.some((q) => !q.data);
  if (incomplete || pending)
    return {
      status: 'waiting' as const,
      incomplete,
      error: error ?? failed?.error,
    };
  const today = last.businessDay;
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
    hasRoomsAccess: last.scopeCount > 0,
    hasScheduleAccess: (visit: boolean) =>
      scope.apartments.some((a) => canReadSchedule(a.apartmentId, visit)),
  };
}
