import type { Room } from '@rental-hub/api-client';
import RoomMatrixFloors from '../apartments/RoomMatrixFloors';
import roomOverviewStyles from './RoomOverviewGroups.module.css';

type RoomGroup = { apartment: Room['apartment']; rooms: Room[] };

/** 按房间首次出现的顺序排列公寓，追加数据时保留各组的相对位置。 */
function groupRoomsByApartment(rooms: Room[]) {
  const groups = new Map<string, RoomGroup>();
  for (const room of rooms) {
    const group = groups.get(room.apartmentId) ?? {
      apartment: room.apartment,
      rooms: [],
    };
    group.rooms.push(room);
    groups.set(room.apartmentId, group);
  }
  return [...groups];
}

/** 每个公寓展示一组可横向滚动的房间矩阵，每层一行。 */
export default function RoomOverviewGroups({
  rooms,
  onOpen,
}: {
  rooms: Room[];
  onOpen: (room: Room) => void;
}) {
  return (
    <div className={roomOverviewStyles.roomOverviewGroups}>
      {groupRoomsByApartment(rooms).map(([id, group]) => (
        <section
          className={roomOverviewStyles.roomOverviewGroup}
          key={id}
          aria-labelledby={`room-overview-apartment-${id}`}
        >
          <header className={roomOverviewStyles.roomOverviewGroupHeading}>
            <h2 id={`room-overview-apartment-${id}`}>
              {group.apartment?.name ?? '未标注公寓'}
            </h2>
            {group.apartment?.address && <p>{group.apartment.address}</p>}
          </header>
          <RoomMatrixFloors
            className={roomOverviewStyles.roomOverviewFloors}
            rooms={group.rooms}
            showListingInfo
            action="select"
            onOpen={onOpen}
          />
        </section>
      ))}
    </div>
  );
}
