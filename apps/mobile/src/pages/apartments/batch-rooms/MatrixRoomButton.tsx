import { ActionSheet, Button } from 'antd-mobile';
import {
  formatRoomNumber,
  type MatrixRoomTarget,
  type RoomCell,
  type RoomMatrix,
} from './room-drafts';

/** 让整个房间单元格可点击，重叠的已有房号可分别选择编辑。 */
export default function MatrixRoomButton({
  cell,
  matrix,
  pending,
  onEdit,
}: {
  cell: RoomCell;
  matrix: RoomMatrix;
  pending: boolean;
  onEdit: (target: MatrixRoomTarget) => void;
}) {
  const existing = cell.existingRooms ?? [];
  const roomNo = existing.length
    ? existing.map((room) => room.roomNo).join(' / ')
    : formatRoomNumber(matrix, cell.floor, cell.column);
  /** 选择单元格对应房间，不改变房号、楼层和已有房间状态。 */
  const open = () => {
    if (!existing.length) {
      onEdit({ kind: 'draft', cell });
      return;
    }
    if (existing.length === 1) {
      onEdit({ kind: 'existing', room: existing[0] });
      return;
    }
    ActionSheet.show({
      extra: '选择要编辑的已有房间',
      cancelText: '取消',
      closeOnAction: true,
      actions: existing.map((room) => ({
        key: room.id,
        text: room.roomNo,
        onClick: () => onEdit({ kind: 'existing', room }),
      })),
    });
  };
  return (
    <Button
      block
      fill="none"
      className="batch-matrix-room-button"
      disabled={pending}
      onClick={open}
      aria-label={`编辑${existing.length ? '已有' : '新增'}房间 ${roomNo}`}
    >
      <span
        className={`batch-matrix-room${existing.length ? ' is-existing' : ' is-new'}`}
        title={roomNo}
      >
        <span className="batch-matrix-room-number">{roomNo}</span>
        <span className="batch-matrix-existing-label">
          {existing.length ? '已存在' : '新增'}
        </span>
      </span>
    </Button>
  );
}
