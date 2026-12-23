import { useEffect, useState } from 'react';
import { Input, Toast } from 'antd-mobile';
import {
  useAccountAccessControllerChoices,
  useApartmentsControllerBatchCreateRooms,
} from '@rental-hub/api-client';
import Form from '../../../../../components/Form';
import { amountRule } from '../../../../../lib/amount-rule';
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

/** 只提交矩阵中的新增房号，统一目标价不覆盖原有房间。 */
export default function BatchRoomsEditor({
  apartmentId,
  existingRooms,
  onEdit,
  onSaved,
}: {
  apartmentId: string;
  existingRooms: ExistingRoom[];
  onEdit: (dirty: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const [initial] = useState(() => createRoomMatrix(existingRooms));
  const [matrix, setMatrix] = useState(initial);
  const mutation = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess: async ({ data }) => {
        await onSaved();
        Toast.show({
          icon: 'success',
          content:
            data && data.length ? `已新增 ${data.length} 间房` : '没有新增房间',
        });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const rooms = toRoomDrafts(matrix);
  const usage = useAccountAccessControllerChoices({
    query: { refetchOnMount: 'always' },
  }).data?.data.find((a) => a.apartmentId === apartmentId);
  const extra =
    usage && usage.rooms >= 0
      ? existingRooms.length + rooms.length - usage.rooms
      : 0;
  const error =
    extra > 0
      ? '超出房间上限 ' + extra + ' 间，请减少新增数量'
      : rooms.length
        ? getRoomsError(
            rooms,
            existingRooms.map((room) => room.roomNo),
          )
        : undefined;
  const dirty = rooms.length > 0 || matrix.prefix !== initial.prefix;
  useEffect(() => onEdit(dirty), [dirty, onEdit]);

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
  const submit = ({ targetRent }: { targetRent?: string }) => {
    if (!rooms.length || error || mutation.isPending) return;
    const drafts = targetRent
      ? rooms.map((room) => ({ ...room, targetRent: Number(targetRent) }))
      : rooms;
    mutation.mutate({ id: apartmentId, data: { rooms: drafts } });
  };
  return (
    <div className="min-w-0">
      <BatchRoomsSetup
        matrix={matrix}
        pending={mutation.isPending}
        onChange={changeMatrix}
      />
      <Form
        className="-mx-4"
        onFinish={submit}
        footer={
          <Form.Submit
            size="middle"
            block
            color="primary"
            loading={mutation.isPending}
            disabled={mutation.isPending || !rooms.length || !!error}
          >
            {rooms.length ? `保存新增的 ${rooms.length} 间房` : '保存新增房间'}
          </Form.Submit>
        }
      >
        {usage && (
          <p aria-live="polite">
            当前 {existingRooms.length} /{' '}
            {usage.rooms < 0 ? '不限' : usage.rooms} 间 · 新增 {rooms.length} 间
            · 合计 {existingRooms.length + rooms.length} 间
          </p>
        )}
        {!!rooms.length && (
          <Form.Item
            name="targetRent"
            preserve={false}
            label="新增房间目标月租（元）"
            rules={[amountRule(0, 9999999999.99)]}
            description="仅应用于本次新增的房间。"
          >
            <Input
              className="field-input"
              inputMode="decimal"
              disabled={mutation.isPending}
              placeholder="选填，可稍后分开定价"
            />
          </Form.Item>
        )}
        <div className="px-4">
          <RoomMatrixEditor
            matrix={matrix}
            pending={mutation.isPending}
            onChange={changeMatrix}
          />
        </div>
        {error && (
          <p className="p-3 text-status-error text-ui-secondary" role="alert">
            {error}
          </p>
        )}
      </Form>
    </div>
  );
}
