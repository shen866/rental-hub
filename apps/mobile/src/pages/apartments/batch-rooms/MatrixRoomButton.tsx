import { ActionSheet, Button } from 'antd-mobile';
import batchRoomsStyles from './batch-rooms.module.css';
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
        className={`${batchRoomsStyles.batchMatrixRoom} ${batchRoomsStyles.isExisting}`}
        title={roomNo}
      >
        <span className={batchRoomsStyles.batchMatrixRoomNumber}>{roomNo}</span>
        <span className={batchRoomsStyles.batchMatrixExistingLabel}>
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
    <Button
      block
      fill="none"
      className={batchRoomsStyles.batchMatrixRoomButton}
      disabled={pending}
      onClick={open}
      aria-label={`管理新增房间 ${roomNo}`}
    >
      <span
        className={`${batchRoomsStyles.batchMatrixRoom} ${batchRoomsStyles.isNew}`}
        title={roomNo}
      >
        <span className={batchRoomsStyles.batchMatrixRoomNumber}>{roomNo}</span>
        <span className={batchRoomsStyles.batchMatrixExistingLabel}>新增</span>
      </span>
    </Button>
  );
}
