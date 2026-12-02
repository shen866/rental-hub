import type { ComponentProps } from 'react';
import type { Room } from '@rental-hub/api-client';
import { compareRoomsByFloorAndNumber } from './room';
import styles from './RoomMatrix.module.css';
import RoomMatrix from './RoomMatrix';

/** 按楼层和房号排列，未填写楼层的房间集中在最后一组。 */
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

/** 每个楼层从新的一行开始，并保留房间矩阵的交互。 */
export default function RoomMatrixFloors({
  rooms,
  className,
  ...matrixProps
}: ComponentProps<typeof RoomMatrix> & { className: string }) {
  return (
    <div className={className}>
      {groupRoomsByFloor(rooms).map(([floor, floorRooms]) => (
        <div
          key={floor ?? 'unknown'}
          role="group"
          aria-label={floor === null ? '楼层未填' : `${floor} 层`}
        >
          <h3 className={styles.floorLabel}>
            {floor === null ? '楼层未填' : `${floor} 层`}
          </h3>
          <RoomMatrix rooms={floorRooms} {...matrixProps} />
        </div>
      ))}
    </div>
  );
}
