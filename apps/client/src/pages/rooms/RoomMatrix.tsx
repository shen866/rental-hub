import type { WorkspaceRoomDto } from '@rental-hub/api-client';
import { labels, status } from './status';

/** 楼层固定在横向滚动区左侧，迷你矩阵以同样顺序按楼层排布。 */
export default function RoomMatrix({
  rooms,
  onPick,
}: {
  rooms: WorkspaceRoomDto[];
  onPick?: (room: WorkspaceRoomDto) => void;
}) {
  const floors = Map.groupBy(rooms, (r) => r.floor);
  const width = Math.max(...Array.from(floors.values(), (row) => row.length));
  const pitch = Math.min(7, 110 / width, 84 / floors.size);
  const gap = Math.min(1, pitch / 4);
  const size = pitch - gap;
  return (
    <div
      className={onPick ? 'matrix' : 'mini'}
      aria-hidden={!onPick}
      style={onPick ? undefined : { gap }}
    >
      {Array.from(floors, ([floor, row]) => (
        <div className="floor" key={floor ?? 'other'}>
          {onPick && <strong>{floor === null ? '其他' : floor + 'F'}</strong>}
          {row.map((room) => {
            const tone = status(room.days[0]);
            return onPick ? (
              <button
                key={room.roomId}
                data-tone={tone}
                aria-label={room.roomNo + ' ' + labels[tone]}
                onClick={() => onPick(room)}
              >
                {room.roomNo}
              </button>
            ) : (
              <i
                key={room.roomId}
                data-tone={tone}
                style={{ width: size, height: size }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
