import { AddOutline, CloseOutline } from 'antd-mobile-icons';
import ActionButton from '../../../components/ActionButton';
import { useState } from 'react';
import NumberMatrixPicker from './NumberMatrixPicker';
import batchRoomsStyles from './batch-rooms.module.css';
import {
  addMatrixRooms,
  getMatrixAxes,
  getUnavailableNumbers,
  MAX_ROOM_NUMBER,
  type RoomMatrix,
} from './room-drafts';

/** 给指定楼层添加新编号，应用范围内已有的编号不可再次选择。 */
export default function AddNumbersForm({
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
  const existing = getMatrixAxes(matrix).floors;
  const [floors, setFloors] = useState(existing);
  const [numbers, setNumbers] = useState<number[]>([]);
  const unavailable = getUnavailableNumbers(matrix, floors);
  const changeFloors = (selected: number[]) => {
    setFloors(selected);
    const blocked = new Set(getUnavailableNumbers(matrix, selected));
    setNumbers((current) => current.filter((number) => !blocked.has(number)));
  };
  return (
    <div className={batchRoomsStyles.batchAddForm} aria-label="添加编号表单">
      <NumberMatrixPicker
        label="编号选择"
        value={numbers}
        onChange={setNumbers}
        disabledValues={unavailable}
        padded
        max={MAX_ROOM_NUMBER}
        disabled={pending || !floors.length}
      />
      <NumberMatrixPicker
        label="应用楼层范围"
        value={floors}
        onChange={changeFloors}
        numbers={existing}
        allowAll
        disabled={pending}
      />
      <p className={batchRoomsStyles.batchRoomsHint}>
        所选楼层中已存在的编号不可选；切换楼层会清除不再适用的编号选择。
      </p>
      <div className={batchRoomsStyles.batchAddFormActions}>
        <ActionButton
          icon={<CloseOutline />}
          fill="none"
          disabled={pending}
          onClick={onClose}
        >
          取消
        </ActionButton>
        <ActionButton
          icon={<AddOutline />}
          color="primary"
          disabled={pending || !floors.length || !numbers.length}
          onClick={() => {
            if (onChange(addMatrixRooms(matrix, floors, numbers))) onClose();
          }}
        >
          添加 {floors.length * numbers.length} 间房间
        </ActionButton>
      </div>
    </div>
  );
}
