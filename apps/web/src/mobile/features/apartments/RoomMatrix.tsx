import { Button } from 'antd-mobile';
import type { Apartment, Lease } from '@rental-hub/api-client';
import { money, statusText } from '../../lib/format';

export type RoomRecord = Apartment['rooms'][number];

export function findRoomLease(roomId: string, leases: Lease[]) {
  return leases.find(
    (lease) =>
      lease.room.id === roomId &&
      ['PENDING_PAYMENT', 'ACTIVE', 'TERMINATING', 'EXPIRED'].includes(
        lease.status,
      ),
  );
}

export function roomStatusText(room: RoomRecord, lease?: Lease) {
  return lease?.status === 'TERMINATING' ? '退租中' : statusText(room.status);
}

/** 按楼层展示房间，并将每个房间的状态和操作交给当前页面处理。 */
export default function RoomMatrix({
  rooms,
  leases,
  onRoomSelect,
  compact = false,
}: {
  rooms: RoomRecord[];
  leases: Lease[];
  onRoomSelect: (room: RoomRecord, lease?: Lease) => void;
  compact?: boolean;
}) {
  const floors = rooms.reduce((groups, room) => {
    const floor = room.floor ?? 0;
    groups.set(floor, [...(groups.get(floor) ?? []), room]);
    return groups;
  }, new Map<number, RoomRecord[]>());

  return (
    <div className={`room-matrix ${compact ? 'room-matrix-compact' : ''}`}>
      {[...floors.entries()]
        .sort(([left], [right]) => right - left)
        .map(([floor, floorRooms]) => (
          <section className="room-floor" key={floor}>
            <h2>{floor === 0 ? '未设置楼层' : `${floor} 层`}</h2>
            <div className="room-grid">
              {floorRooms.map((room) => {
                const lease = findRoomLease(room.id, leases);
                const status = roomStatusText(room, lease);
                return (
                  <Button
                    fill="none"
                    key={room.id}
                    className={`room-card ${room.status.toLowerCase()} ${lease?.status === 'TERMINATING' ? 'checkout' : ''}`}
                    aria-label={`查看房间 ${room.roomNo} 详情，当前${status}`}
                    onClick={() => onRoomSelect(room, lease)}
                  >
                    <strong>{room.roomNo}</strong>
                    <span>{room.layout || status}</span>
                    <small>
                      {room.targetRent ? money(room.targetRent) : status}
                    </small>
                    <i>{status}</i>
                  </Button>
                );
              })}
            </div>
          </section>
        ))}
    </div>
  );
}
