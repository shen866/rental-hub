import { Input, Button } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import usePopupTarget from '../../../../../hooks/usePopupTarget';
import Form from '../../../../../components/Form';
import AddFloorsForm from './AddFloorsForm';
import AddNumbersForm from './AddNumbersForm';
import { getMatrixAxes, type RoomMatrix } from './room-drafts';

/** 在矩阵上方提供追加房间入口和统一前缀。 */
export default function BatchRoomsSetup({
  matrix,
  pending,
  onChange,
}: {
  matrix: RoomMatrix;
  pending: boolean;
  onChange: (matrix: RoomMatrix) => boolean;
}) {
  const [mode, setMode] = useState<'floors' | 'numbers' | null>(null);
  const [panel, transition] = usePopupTarget(mode);
  const AddRoomsForm = panel === 'floors' ? AddFloorsForm : AddNumbersForm;
  return (
    <section>
      <div className="flex gap-2 [&>button]:flex-1">
        <Button
          size="small"
          color="primary"
          fill="outline"
          className="brand-foreground"
          disabled={pending}
          onClick={() => setMode('floors')}
        >
          <AddOutline aria-hidden="true" />
          添加楼层
        </Button>
        <Button
          size="small"
          color="primary"
          fill="outline"
          className="brand-foreground"
          disabled={pending || !getMatrixAxes(matrix).floors.length}
          onClick={() => setMode('numbers')}
        >
          <AddOutline aria-hidden="true" />
          添加编号
        </Button>
      </div>
      <Form className="-mx-4">
        <Form.Item label="房号前缀（选填）">
          <Input
            className="field-input"
            aria-label="房号前缀（选填）"
            maxLength={20}
            disabled={pending}
            value={matrix.prefix}
            onChange={(prefix) => {
              onChange({ ...matrix, prefix });
            }}
          />
        </Form.Item>
      </Form>
      {panel && (
        <AddRoomsForm
          transition={transition}
          matrix={matrix}
          pending={pending}
          onChange={onChange}
          onClose={() => setMode(null)}
        />
      )}
    </section>
  );
}
