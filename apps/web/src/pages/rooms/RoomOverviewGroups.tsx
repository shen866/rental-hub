import { useId } from 'react';
import type { MatrixRoom } from '../apartments/RoomMatrix';
import RoomMatrixFloors from '../apartments/RoomMatrixFloors';
import roomOverviewStyles from './RoomOverviewGroups.module.css';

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

/** 按公寓、楼层展示房间矩阵，挂牌信息在签约速览中横向排列。 */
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
  return (
    <div className={roomOverviewStyles.roomOverviewGroups}>
      {groupRoomsByApartment(rooms).map(([id, group]) => (
        <section
          className={roomOverviewStyles.roomOverviewGroup}
          key={id}
          aria-labelledby={`${prefix}-${id}`}
        >
          <header className={roomOverviewStyles.roomOverviewGroupHeading}>
            <h2 id={`${prefix}-${id}`}>
              {group[0].apartment?.name ?? '未标注公寓'}
            </h2>
            {group[0].apartment?.address && <p>{group[0].apartment.address}</p>}
          </header>
          <RoomMatrixFloors
            className={
              showListingInfo
                ? roomOverviewStyles.roomOverviewFloors
                : roomOverviewStyles.compactFloors
            }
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
