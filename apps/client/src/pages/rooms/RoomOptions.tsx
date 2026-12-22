import { clsx } from 'clsx';
import {
  floorButtonClasses,
  floorUnitsClasses,
  roomChoicesClasses,
} from '../../components/business/styles';

import { Button } from '../../components/ui';

const listButtonClasses =
  'tw:px-sm tw:aria-pressed:bg-selected tw:aria-pressed:shadow-chosen';

/**
 * 房间多选。工单选房或批量建房。
 * selected 保存房间 ID。按层显示时设 layout 为 floor，已有房间标为 existing 并禁用。onPick 回传 ID 和房号。
 * 工单按房间 ID 选择，批量建房按房号选择，已有房号只读。
 *
 * @example
 * ```tsx
 * <RoomOptions rooms={rooms} selected={selected} onPick={onPick} />
 * ```
 */
export function RoomOptions({
  rooms,
  selected,
  onPick,
  layout = 'list',
}: {
  rooms: { id: string; roomNo: string; existing?: boolean }[];
  selected: string[];
  onPick: (id: string, no: string) => void;
  layout?: 'list' | 'floor';
}) {
  const chosen = new Set(selected);
  return (
    <div className={layout === 'list' ? roomChoicesClasses : floorUnitsClasses}>
      {rooms.map(({ id, roomNo, existing }) => (
        <Button
          key={id}
          appearance={layout === 'list' ? 'link' : 'plain'}
          className={
            layout === 'floor'
              ? clsx(
                  floorButtonClasses,
                  'tw:disabled:bg-page tw:disabled:text-secondary',
                )
              : listButtonClasses
          }
          disabled={existing}
          aria-pressed={!existing && chosen.has(id)}
          onClick={() => onPick(id, roomNo)}
        >
          {roomNo}
          {existing && <small>已有</small>}
        </Button>
      ))}
    </div>
  );
}
