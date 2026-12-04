import { ActionSheet } from 'antd-mobile';
import {
  formatRoomNumber,
  type RoomCell,
  type RoomMatrix,
} from './room-drafts';

/** 已有房间仅展示，新增房间可打开删除操作。 */
export default function MatrixRoomButton({
  cell,
  matrix,
  pending,
  onRemove,
}: {
  cell: RoomCell;
  matrix: RoomMatrix;
  pending: boolean;
  onRemove: () => void;
}) {
  const existing = cell.existingRooms ?? [];
  if (existing.length) {
    const roomNo = existing.map((room) => room.roomNo).join(' / ');
    return (
      <span
        className="scope-batch-rooms-batch-matrix-room block py-0.5 px-1 font-semibold overflow-hidden text-ellipsis
          [.scope-batch-rooms-batch-matrix-room&]:[color:var(--matrix-existing-color)]
          [.scope-batch-rooms-batch-matrix-legend_&]:[color:var(--matrix-existing-color)]"
        title={roomNo}
      >
        <span className="block overflow-hidden text-ellipsis">{roomNo}</span>
        <span className="block text-ui-caption font-normal leading-ui-body">
          已存在
        </span>
      </span>
    );
  }

  const roomNo = formatRoomNumber(matrix, cell.floor, cell.column);
  const open = () => {
    ActionSheet.show({
      extra: `房间 ${roomNo}`,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
        { key: 'remove', text: '删除房间', danger: true, onClick: onRemove },
      ],
    });
  };
  return (
    <button
      type="button"
      className="w-full min-h-11 bg-transparent border-0 text-primary [font-family:inherit] [font-size:inherit]
        cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed scope-batch-rooms-batch-matrix-room block
        py-0.5 px-1 font-semibold overflow-hidden text-ellipsis
        [.scope-batch-rooms-batch-matrix-room&]:[color:var(--matrix-new-color)]
        [.scope-batch-rooms-batch-matrix-legend_&]:[color:var(--matrix-new-color)]"
      title={roomNo}
      disabled={pending}
      onClick={open}
      aria-label={`管理新增房间 ${roomNo}`}
    >
      <span className="block overflow-hidden text-ellipsis">{roomNo}</span>
      <span className="block text-ui-caption font-normal leading-ui-body">
        新增
      </span>
    </button>
  );
}
