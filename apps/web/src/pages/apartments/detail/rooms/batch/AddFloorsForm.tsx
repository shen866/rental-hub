import ResponsiveOverlay from '../../../../../components/ResponsiveOverlay/ResponsiveOverlay';
import type { PopupTransition } from '../../../../../hooks/usePopupTarget';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import Form from '../../../../../components/Form';
import NumberMatrixPicker from './NumberMatrixPicker';
import {
  addMatrixRooms,
  getMatrixAxes,
  MAX_FLOOR,
  MAX_ROOM_NUMBER,
  type RoomMatrix,
} from './room-drafts';

/** 选择尚未添加的楼层，并为每层添加相同的一组编号。 */
export default function AddFloorsForm({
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
  const [floors, setFloors] = useState<number[]>([]);
  const [numbers, setNumbers] = useState<number[]>([]);
  const existing = getMatrixAxes(matrix).floors;
  return (
    <ResponsiveOverlay
      presentation="drawer"
      {...transition}
      label="添加楼层"
      onClose={onClose}
      hasChanges={floors.length > 0 || numbers.length > 0}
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
        aria-label="添加楼层表单"
      >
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
      </Form>
    </ResponsiveOverlay>
  );
}
