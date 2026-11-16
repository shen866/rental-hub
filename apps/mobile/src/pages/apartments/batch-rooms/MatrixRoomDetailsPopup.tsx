import { Button, Form, Popup, Toast } from 'antd-mobile';
import { Input } from '../../../components/FieldControls';
import { useRoomsControllerUpdate } from '@rental-hub/api-client';
import { getErrorMessage } from '../../../lib/format';
import { DEFAULT_ROOM_LAYOUT } from '../../../lib/room';
import {
  formatRoomNumber,
  type MatrixRoomTarget,
  type RoomDetails,
  type RoomMatrix,
} from './room-drafts';

type DetailValues = { layout?: string; area?: string; targetRent?: string };
const nonNegativeNumber = {
  validator: (_rule: unknown, value?: string) =>
    !value || (Number.isFinite(Number(value)) && Number(value) >= 0)
      ? Promise.resolve()
      : Promise.reject(new Error('请输入不小于 0 的数字')),
};

/** 编辑房间资料；已有房间立即保存，新增房间保存在本次建房草稿中。 */
export default function MatrixRoomDetailsPopup({
  target,
  matrix,
  onSave,
  onDelete,
  onClose,
}: {
  target: MatrixRoomTarget;
  matrix: RoomMatrix;
  onSave: (details: RoomDetails) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const existing = target.kind === 'existing';
  const room = target.kind === 'existing' ? target.room : target.cell;
  const roomNo =
    target.kind === 'existing'
      ? target.room.roomNo
      : formatRoomNumber(matrix, target.cell.floor, target.cell.column);
  const mutation = useRoomsControllerUpdate({
    mutation: {
      onSuccess: (_response, variables) => {
        onSave(variables.data);
        Toast.show({ icon: 'success', content: '房间资料已保存' });
      },
      onError: (error) =>
        Toast.show({ icon: 'fail', content: getErrorMessage(error) }),
    },
  });
  const close = () => {
    if (!mutation.isPending) onClose();
  };
  /** 新增资料留在草稿中，已有资料通过生成式接口保存。 */
  const save = (values: DetailValues) => {
    if (mutation.isPending) return;
    const details = {
      layout: values.layout?.trim() || undefined,
      area: values.area ? Number(values.area) : undefined,
      targetRent: values.targetRent ? Number(values.targetRent) : undefined,
    };
    if (target.kind === 'existing') {
      mutation.mutate({ id: target.room.id, data: details });
      return;
    }
    onSave(details);
  };
  return (
    <Popup
      visible
      onClose={close}
      onMaskClick={close}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">编辑房间 {roomNo}</h2>
        <p className="popup-subtitle">
          {existing
            ? '已有房间的资料保存后立即生效，此处不可删除。'
            : '资料将在创建房间时一起保存，可移除此新增房间。'}
        </p>
        <Form
          initialValues={{
            layout: room.layout?.trim() || DEFAULT_ROOM_LAYOUT,
            area: room.area?.toString(),
            targetRent: room.targetRent?.toString(),
          }}
          onFinish={save}
          footer={
            <div className="batch-room-details-actions">
              {!existing && (
                <Button color="danger" fill="outline" onClick={onDelete}>
                  删除房间
                </Button>
              )}
              <Button
                block
                color="primary"
                type="submit"
                loading={mutation.isPending}
                disabled={mutation.isPending}
              >
                保存资料
              </Button>
            </div>
          }
        >
          <Form.Item
            name="layout"
            label="户型"
            rules={[
              { required: true, whitespace: true, message: '请输入户型' },
            ]}
          >
            <Input
              aria-label="户型"
              placeholder="例如：一室一厅"
              maxLength={50}
              disabled={mutation.isPending}
            />
          </Form.Item>
          <Form.Item
            name="area"
            label="面积（㎡）"
            rules={[
              nonNegativeNumber,
              {
                required: existing && room.area != null,
                message: '请输入面积',
              },
            ]}
          >
            <Input
              aria-label="面积"
              type="number"
              inputMode="decimal"
              placeholder="选填"
              disabled={mutation.isPending}
            />
          </Form.Item>
          <Form.Item
            name="targetRent"
            label="目标租金（元/月）"
            rules={[
              nonNegativeNumber,
              {
                required: existing && room.targetRent != null,
                message: '请输入目标租金',
              },
            ]}
          >
            <Input
              aria-label="目标租金"
              type="number"
              inputMode="decimal"
              placeholder="选填"
              disabled={mutation.isPending}
            />
          </Form.Item>
        </Form>
      </div>
    </Popup>
  );
}
