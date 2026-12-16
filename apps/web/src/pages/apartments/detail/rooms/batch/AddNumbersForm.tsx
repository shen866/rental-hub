import ResponsiveOverlay from '../../../../../components/ResponsiveOverlay/ResponsiveOverlay';
import type { PopupTransition } from '../../../../../hooks/usePopupTarget';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import Form from '../../../../../components/Form';
import NumberMatrixPicker from './NumberMatrixPicker';
import {
  addMatrixRooms,
  getMatrixAxes,
  getUnavailableNumbers,
  MAX_ROOM_NUMBER,
  type RoomMatrix,
} from './room-drafts';

/** 给指定楼层添加新编号，应用范围内已有的编号不可再次选择。 */
export default function AddNumbersForm({
  transition,
  matrix,
  pending,
  onChange,
  onClose,
}: {
  transition: PopupTransition;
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
    <ResponsiveOverlay
      presentation="drawer"
      {...transition}
      label="添加编号"
      onClose={onClose}
      hasChanges={floors.length !== existing.length || numbers.length > 0}
    >
      <Form
        onFinish={() => {
          if (
            !pending &&
            floors.length &&
            numbers.length &&
            onChange(addMatrixRooms(matrix, floors, numbers))
          )
            onClose();
        }}
        footer={
          <Form.Submit
            block
            color="primary"
            disabled={pending || !floors.length || !numbers.length}
          >
            <AddOutline aria-hidden="true" />
            添加 {floors.length * numbers.length} 间房间
          </Form.Submit>
        }
        aria-label="添加编号表单"
      >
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
        <p className="meta-text [margin:var(--space-8)_0_var(--space-12)] [overflow-wrap:anywhere]">
          所选楼层中已存在的编号不可选；切换楼层会清除不再适用的编号选择。
        </p>
      </Form>
    </ResponsiveOverlay>
  );
}
