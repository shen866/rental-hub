import type { WorkspaceRoomDto } from '@rental-hub/api-client';
import { Matrix } from '../../components/business/Housing';
import { status } from './status';

/** 只用房间 ID 回查服务端对象，避免同名房号误选。 */
export default function RoomMatrix({
  rooms,
  onPick,
}: {
  rooms: WorkspaceRoomDto[];
  onPick?: (room: WorkspaceRoomDto) => void;
}) {
  const units = rooms.map((r) => ({
    id: r.roomId,
    no: r.roomNo,
    floor: r.floor,
    tone: status(r.days[0]),
  }));
  return (
    <Matrix
      units={units}
      onPick={
        onPick
          ? (unit) => {
              const room = rooms.find((r) => r.roomId === unit.id);
              if (room) onPick(room);
            }
          : undefined
      }
    />
  );
}
