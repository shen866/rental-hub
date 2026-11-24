import ActionButton from '../../../components/ActionButton';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { Input } from '../../../components/FieldControls';
import AddFloorsForm from './AddFloorsForm';
import AddNumbersForm from './AddNumbersForm';
import { getMatrixAxes, type RoomMatrix } from './room-drafts';
import batchRoomsStyles from './batch-rooms.module.css';

/** 在矩阵上方提供追加房间入口和统一前缀。 */
export default function BatchRoomsSetup({
  matrix,
  pending,
  onChange,
  onFormOpenChange,
}: {
  matrix: RoomMatrix;
  pending: boolean;
  onChange: (matrix: RoomMatrix) => boolean;
  onFormOpenChange: (open: boolean) => void;
}) {
  const [mode, setMode] = useState<'floors' | 'numbers' | null>(null);
  const openForm = (next: 'floors' | 'numbers' | null) => {
    setMode(next);
    onFormOpenChange(next !== null);
  };
  return (
    <section>
      <div className={batchRoomsStyles.batchMatrixAddButtons}>
        <ActionButton
          icon={<AddOutline />}
          size="small"
          color="primary"
          fill={mode === 'floors' ? 'solid' : 'outline'}
          disabled={pending}
          onClick={() => openForm('floors')}
        >
          添加层
        </ActionButton>
        <ActionButton
          icon={<AddOutline />}
          size="small"
          color="primary"
          fill={mode === 'numbers' ? 'solid' : 'outline'}
          disabled={pending || !getMatrixAxes(matrix).floors.length}
          onClick={() => openForm('numbers')}
        >
          添加编号
        </ActionButton>
      </div>
      <label className={batchRoomsStyles.batchPrefixField}>
        前缀（选填）
        <Input
          aria-label="前缀"
          maxLength={20}
          disabled={pending}
          value={matrix.prefix}
          onChange={(prefix) => {
            onChange({ ...matrix, prefix });
          }}
        />
      </label>
      {mode === 'floors' && (
        <AddFloorsForm
          matrix={matrix}
          pending={pending}
          onChange={onChange}
          onClose={() => openForm(null)}
        />
      )}
      {mode === 'numbers' && (
        <AddNumbersForm
          matrix={matrix}
          pending={pending}
          onChange={onChange}
          onClose={() => openForm(null)}
        />
      )}
    </section>
  );
}
