import { today as localToday } from '../../lib/today';
import { useScope } from '../../auth/useScope';
import { useRoomProfiles } from '../rooms/useRoomProfiles';
import { useRooms } from '../rooms/useRooms';
import { recruitUnit } from './recruitmentRules';

export function useRecruitment(
  mode: 'visits' | 'matching' | 'inventory' = 'inventory',
) {
  const { label } = useScope();
  const enabled = mode !== 'visits';
  const { last, byApartment, error, loading } = useRooms(enabled);
  const groups = enabled ? Array.from(byApartment) : [];
  const queries = useRoomProfiles(
    groups.map(([id]) => id),
    enabled,
  );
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
  };
}
