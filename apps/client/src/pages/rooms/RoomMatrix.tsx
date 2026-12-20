import { Matrix } from '../../components/business/Housing';

import type { WorkspaceRoomDto } from '@rental-hub/api-client';
import { status } from './status';

export function unitsFor(rooms: WorkspaceRoomDto[]) {
  return rooms.map((r) => ({
    id: r.roomId,
    no: r.roomNo,
    floor: r.floor,
    tone: status(r.days[0]),
  }));
}
export default function RoomMatrix({
  rooms,
  onPick,
}: {
  rooms: WorkspaceRoomDto[];
  onPick?: (room: WorkspaceRoomDto) => void;
}) {
  const byId = new Map(rooms.map((r) => [r.roomId, r]));
  return (
    <Matrix
      units={unitsFor(rooms)}
      onPick={
        onPick
          ? (u) => {
              const r = byId.get(u.id);
              if (r) onPick(r);
            }
          : undefined
      }
    />
  );
}
