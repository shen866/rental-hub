import { Button } from 'antd-mobile';
import { AddOutline, CloseOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import NumberMatrixPicker from './NumberMatrixPicker';
import {
  addMatrixRooms,
  getMatrixAxes,
  MAX_FLOOR,
  MAX_ROOM_NUMBER,
  type RoomMatrix,
} from './room-drafts';
import batchRoomsStyles from './batch-rooms.module.css';

/** 选择尚未添加的楼层，并为每层添加相同的一组编号。 */
export default function AddFloorsForm({
  matrix,
  pending,
  onChange,
  onClose,
}: {
  matrix: RoomMatrix;
  pending: boolean;
  onChange: (matrix: RoomMatrix) => boolean;
  onClose: () => void;
}) {
  const [floors, setFloors] = useState<number[]>([]);
  const [numbers, setNumbers] = useState<number[]>([]);
  const existing = getMatrixAxes(matrix).floors;
  return (
    <div className={batchRoomsStyles.batchAddForm} aria-label="添加层表单">
      <NumberMatrixPicker
        label="楼层选择"
        value={floors}
        onChange={setFloors}
        disabledValues={existing}
        min={-MAX_FLOOR}
        max={MAX_FLOOR}
        disabled={pending}
      />
      <NumberMatrixPicker
        label="每层编号选择"
        value={numbers}
        onChange={setNumbers}
        padded
        max={MAX_ROOM_NUMBER}
        disabled={pending}
      />
      <div className={batchRoomsStyles.batchAddFormActions}>
        <Button size="small" fill="none" disabled={pending} onClick={onClose}>
          <CloseOutline aria-hidden="true" />
          取消
        </Button>
        <Button
          size="small"
          color="primary"
          disabled={pending || !floors.length || !numbers.length}
          onClick={() => {
            if (onChange(addMatrixRooms(matrix, floors, numbers))) onClose();
          }}
        >
          <AddOutline aria-hidden="true" />
          添加 {floors.length * numbers.length} 间房间
        </Button>
      </div>
    </div>
  );
}
