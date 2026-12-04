import { useState } from 'react';
import { Button, Dialog, Toast, NavBar } from 'antd-mobile';
import { useApartmentsControllerBatchCreateRooms } from '@rental-hub/api-client';
import { getErrorMessage } from '../../../../../lib/format';
import BatchRoomsSetup from './BatchRoomsSetup';
import RoomMatrixEditor from './RoomMatrixEditor';
import {
  getMatrixError,
  getRoomsError,
  toRoomDrafts,
  type RoomMatrix,
  type ExistingRoom,
} from './room-drafts';
import { createRoomMatrix } from './existing-room-matrix';

/** 在独立页面生成、调整并提交房间矩阵。 */
export default function BatchRoomsEditor({
  apartmentId,
  existingRooms,
  onClose,
  onSaved,
}: {
  apartmentId: string;
  existingRooms: ExistingRoom[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [matrix, setMatrix] = useState(() => createRoomMatrix(existingRooms));
  const [adding, setAdding] = useState(false);
  const mutation = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '房间已批量建立' });
        onSaved();
        onClose();
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const rooms = toRoomDrafts(matrix);
  const error = rooms.length
    ? getRoomsError(
        rooms,
        existingRooms.map((room) => room.roomNo),
      )
    : undefined;
  const changeMatrix = (next: RoomMatrix) => {
    if (mutation.isPending) return false;
    const message = getMatrixError(next);
    if (message) {
      Toast.show({ content: message });
      return false;
    }
    setMatrix(next);
    return true;
  };
  /** 提交期间禁止退出，有矩阵时确认放弃草稿。 */
  const close = async () => {
    if (mutation.isPending) return;
    if (
      (!rooms.length && !adding) ||
      (await Dialog.confirm({
        title: '退出批量添加？',
        content: '本次未创建的房间将不会保存。',
        confirmText: '退出',
        cancelText: '继续编辑',
      }))
    )
      onClose();
  };
  const submit = () => {
    if (!rooms.length || error || mutation.isPending || adding) return;
    mutation.mutate({ id: apartmentId, data: { rooms } });
  };
  return (
    <>
      <header className="page-header">
        <NavBar
          className="[--height:var(--page-header-nav-height)]"
          onBack={() => void close()}
        >
          <h1>批量添加房间</h1>
        </NavBar>
      </header>
      <div>
        <BatchRoomsSetup
          matrix={matrix}
          pending={mutation.isPending}
          onChange={changeMatrix}
          onFormOpenChange={setAdding}
        />
        <RoomMatrixEditor
          matrix={matrix}
          pending={mutation.isPending || adding}
          onChange={changeMatrix}
        />
        {error && (
          <p
            className="p-3 [background:color-mix(in_srgb,var(--status-error)_8%,var(--surface))]
              [color:var(--adm-color-danger)] rounded-[10px] text-ui-secondary"
            role="alert"
          >
            {error}
          </p>
        )}
        <div
          className="sticky bottom-0 z-2
          [padding:var(--space-12)_var(--space-16)_max(var(--space-12),env(safe-area-inset-bottom))] border
          border-solid border-line rounded-ui-card bg-surface"
        >
          <Button
            size="middle"
            block
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending || adding || !rooms.length || !!error}
            onClick={submit}
          >
            保存（新增{rooms.length}间/删除0间）
          </Button>
        </div>
      </div>
    </>
  );
}
