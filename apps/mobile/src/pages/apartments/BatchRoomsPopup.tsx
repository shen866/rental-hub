import { useState } from 'react';
import { Button, Dialog, Popup, Toast } from 'antd-mobile';
import { useApartmentsControllerBatchCreateRooms } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import BatchRoomsSetup from './batch-rooms/BatchRoomsSetup';
import RoomMatrixEditor from './batch-rooms/RoomMatrixEditor';
import {
  getMatrixError,
  getRoomsError,
  toRoomDrafts,
  type RoomMatrix,
  type ExistingRoom,
} from './batch-rooms/room-drafts';
import { createRoomMatrix } from './batch-rooms/existing-room-matrix';
import './batch-rooms/batch-rooms.css';

/** 在同一弹层内生成、调整并提交房间矩阵。 */
export default function BatchRoomsPopup({
  apartmentId,
  visible,
  existingRooms,
  onClose,
  onSaved,
}: {
  apartmentId: string;
  visible: boolean;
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
    <Popup
      visible={visible}
      onClose={() => void close()}
      onMaskClick={() => void close()}
      bodyClassName="bottom-sheet-body batch-rooms-sheet"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup batch-rooms-content">
        <h2 className="popup-title">批量添加</h2>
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
          <p className="batch-rooms-error" role="alert">
            {error}
          </p>
        )}
        <div className="batch-rooms-footer">
          <Button
            block
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending || adding || !rooms.length || !!error}
            onClick={submit}
          >
            创建 {rooms.length} 间房间
          </Button>
        </div>
      </div>
    </Popup>
  );
}
