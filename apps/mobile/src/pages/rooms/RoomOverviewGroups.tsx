import type { Room } from '@rental-hub/api-client';
import RoomMatrix from '../../components/RoomMatrix';
import { compareRoomsByFloorAndNumber } from '../../lib/room';
import roomOverviewStyles from './room-overview.module.css';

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

/** 按楼层和房号排列，未填写楼层的房间集中在最后一行。 */
function groupRoomsByFloor(rooms: Room[]) {
  const floors = new Map<number | null, Room[]>();
  for (const room of [...rooms].sort(compareRoomsByFloorAndNumber)) {
    const floor = room.floor ?? null;
    const floorRooms = floors.get(floor) ?? [];
    floorRooms.push(room);
    floors.set(floor, floorRooms);
  }
  return [...floors];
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
          <div className={roomOverviewStyles.roomOverviewFloors}>
            {groupRoomsByFloor(group.rooms).map(([floor, floorRooms]) => (
              <div
                key={floor ?? 'unknown'}
                role="group"
                aria-label={floor === null ? '楼层未填' : `${floor} 层`}
              >
                <RoomMatrix
                  rooms={floorRooms}
                  showListingInfo
                  onOpen={onOpen}
                />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
