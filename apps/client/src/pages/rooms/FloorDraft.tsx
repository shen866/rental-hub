import { clsx } from 'clsx';
import {
  floorLabelClasses,
  walkFloorStyle,
} from '../../components/business/styles';

import { RoomOptions } from './RoomOptions';

/** 显示每层候选房号，跨楼层保留勾选状态，已有房号不可选。 */
export function FloorDraft({
  rooms,
  existing,
  selected,
  onToggle,
}: {
  rooms: { floor: number; roomNo: string }[];
  existing: Set<string>;
  selected: Set<string>;
  onToggle: (no: string) => void;
}) {
  return (
    <div className="tw:max-h-[32dvh] tw:overflow-auto">
      {Array.from(
        Map.groupBy(rooms, (r) => r.floor),
        ([floor, row]) => (
          <div
            className={clsx('tw:not-first:mt-sm', walkFloorStyle)}
            key={floor}
          >
            <small className={floorLabelClasses}>{floor}F</small>
            <RoomOptions
              layout="floor"
              rooms={row.map(({ roomNo }) => ({
                id: roomNo,
                roomNo,
                existing: existing.has(roomNo),
              }))}
              selected={row
                .filter((r) => selected.has(r.roomNo))
                .map((r) => r.roomNo)}
              onPick={onToggle}
            />
          </div>
        ),
      )}
    </div>
  );
}
