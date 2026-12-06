import { Button } from 'antd-mobile';
import { AddOutline, CloseOutline } from 'antd-mobile-icons';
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
    <Form
      inlineFooter
      className="py-4 px-3 border border-solid border-line rounded-[12px]"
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
        <div className="flex justify-end gap-3 mt-4">
          <Button size="small" fill="none" disabled={pending} onClick={onClose}>
            <CloseOutline aria-hidden="true" />
            取消
          </Button>
          <Form.Submit
            size="small"
            color="primary"
            disabled={pending || !floors.length || !numbers.length}
          >
            <AddOutline aria-hidden="true" />
            添加 {floors.length * numbers.length} 间房间
          </Form.Submit>
        </div>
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
  );
}
