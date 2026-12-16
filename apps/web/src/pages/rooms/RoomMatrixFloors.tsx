import { Button } from 'antd-mobile';
import { compareRoomsByFloorAndNumber } from './room';

import RoomMatrix, {
  type MatrixRoom,
  type RoomMatrixProps,
} from './RoomMatrix';

/** 按楼层和房号排列，未填写楼层的房间集中在最后一组。 */
function groupRoomsByFloor<T extends MatrixRoom>(rooms: T[]) {
  const floors = new Map<number | null, T[]>();
  for (const room of [...rooms].sort(compareRoomsByFloorAndNumber)) {
    const floor = room.floor ?? null;
    const floorRooms = floors.get(floor) ?? [];
    floorRooms.push(room);
    floors.set(floor, floorRooms);
  }
  return [...floors];
}

/** 每个楼层从新的一行开始，并保留房间矩阵的交互。 */
export default function RoomMatrixFloors<T extends MatrixRoom>({
  rooms,
  className,
  onToggleFloor,
  ...matrixProps
}: RoomMatrixProps<T> & {
  className: string;
  onToggleFloor?: (rooms: T[]) => void;
}) {
  return (
    <div className={className}>
      {groupRoomsByFloor(rooms).map(([floor, floorRooms]) => (
        <div
          key={floor ?? 'unknown'}
          role="group"
          aria-label={floor === null ? '楼层未填' : `${floor} 层`}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex flex-wrap items-center gap-2 text-ui-secondary text-muted">
              {floor === null ? '未分配楼层' : `${floor} 层`}
              <span className="font-normal text-ui-meta">
                {floorRooms.length} 间
              </span>
              {matrixProps.showListingInfo && !matrixProps.onOpen && (
                <span className="text-ui-meta text-status-warning">
                  空置{' '}
                  {floorRooms.filter((room) => room.status === 'VACANT').length}{' '}
                  间
                </span>
              )}
            </h3>
            {onToggleFloor && (
              <Button
                className="brand-foreground"
                size="small"
                color="primary"
                fill="none"
                onClick={() => onToggleFloor(floorRooms)}
              >
                {floorRooms.every((room) =>
                  matrixProps.selectedIds?.includes(room.id),
                )
                  ? '取消全选'
                  : floor === null
                    ? '选中本组'
                    : '选中本层'}
              </Button>
            )}
          </div>
          <RoomMatrix rooms={floorRooms} {...matrixProps} />
        </div>
      ))}
    </div>
  );
}
