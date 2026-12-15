import { useAuth } from '../../auth/AuthContext';
import { useId } from 'react';
import type { MatrixRoom } from './RoomMatrix';
import RoomMatrixFloors from './RoomMatrixFloors';

type OverviewRoom = MatrixRoom & {
  apartmentId: string;
  apartment: { name: string; address?: string | null };
};

/** 按房间首次出现的顺序排列公寓，追加数据时保留各组的相对位置。 */
function groupRoomsByApartment(rooms: OverviewRoom[]) {
  const groups = new Map<string, OverviewRoom[]>();
  for (const room of rooms) {
    const group = groups.get(room.apartmentId) ?? [];
    group.push(room);
    groups.set(room.apartmentId, group);
  }
  return [...groups];
}

/** 按公寓、楼层展示房间选择矩阵，签约时同时显示目标月租。 */
export default function RoomOverviewGroups({
  rooms,
  onOpen,
  selectedIds,
  showListingInfo = false,
}: {
  rooms: OverviewRoom[];
  selectedIds?: string[];
  showListingInfo?: boolean;
  onOpen: (room: OverviewRoom) => void;
}) {
  const prefix = useId();
  const { apartment } = useAuth();
  if (apartment)
    return (
      <RoomMatrixFloors
        className="card-grid"
        rooms={rooms}
        selectedIds={selectedIds}
        showListingInfo={showListingInfo}
        action="select"
        onOpen={onOpen}
      />
    );
  return (
    <div className="grid gap-3 min-w-0 lg:grid-cols-[repeat(auto-fit,minmax(min(100%,370px),1fr))] lg:[align-items:start]">
      {groupRoomsByApartment(rooms).map(([id, group]) => (
        <section
          className="grid gap-3 min-w-0 p-3 border border-solid border-line rounded-ui-card bg-surface"
          key={id}
          aria-labelledby={`${prefix}-${id}`}
        >
          <header className="flex flex-wrap items-baseline gap-y-0.5 gap-x-2 [overflow-wrap:anywhere] [&>*]:min-w-0 [&_p]:text-muted [&_p]:text-ui-meta">
            <h2 id={`${prefix}-${id}`}>
              {group[0].apartment?.name ?? '未标注公寓'}
            </h2>
            {group[0].apartment?.address && <p>{group[0].apartment.address}</p>}
          </header>
          <RoomMatrixFloors
            className="grid grid-cols-1 gap-2"
            rooms={group}
            selectedIds={selectedIds}
            showListingInfo={showListingInfo}
            action="select"
            onOpen={onOpen}
          />
        </section>
      ))}
    </div>
  );
}
