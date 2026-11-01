import { Form, Input, Selector, Toast } from 'antd-mobile';
import {
  useRoomsControllerUpdate,
  type Room,
  type UpdateRoomDtoStatus,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import RoomLayoutPicker from '../../components/RoomLayoutPicker';
import { errorMessage, statusText } from '../../lib/format';

type RoomDraft = {
  roomNo: string;
  layout: string;
  area?: number | null;
  floor?: number | null;
  targetRent?: number | null;
  furnishings: string[];
  status: UpdateRoomDtoStatus[];
};
const furnishingOptions = [
  '床',
  '衣柜',
  '空调',
  '洗衣机',
  '冰箱',
  '热水器',
  '宽带',
].map((value) => ({ label: value, value }));

/** 编辑单个房间；状态合法性仍由后端房间生命周期服务校验。 */
export default function RoomEditForm({
  room,
  onClose,
  onSaved,
}: {
  room: Room | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RoomDraft>();
  const update = useRoomsControllerUpdate({
    mutation: {
      onSuccess() {
        Toast.show('房间已保存');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const statusOptions = room
    ? [
        { label: statusText(room.status), value: room.status },
        ...(room.status === 'PREPARING'
          ? [{ label: statusText('VACANT'), value: 'VACANT' as const }]
          : []),
      ]
    : [];
  return (
    <FormSheet
      open={!!room}
      form={form}
      title={`编辑房间 ${room?.roomNo ?? ''}`}
      submitText="保存"
      loading={update.isPending}
      onClose={onClose}
    >
      {room && (
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            roomNo: room.roomNo,
            layout: room.layout,
            area: room.area,
            floor: room.floor,
            targetRent: room.targetRent,
            furnishings: room.furnishings ?? [],
            status: [room.status],
          }}
          onFinish={(values: RoomDraft) =>
            update.mutate({
              id: room.id,
              data: {
                roomNo: values.roomNo.trim(),
                layout: values.layout,
                area: values.area ?? undefined,
                floor: values.floor ?? undefined,
                targetRent: values.targetRent ?? undefined,
                furnishings: values.furnishings,
                status: values.status[0],
              },
            })
          }
        >
          <Form.Item
            name="roomNo"
            label="房号"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input />
          </Form.Item>
          <Form.Item name="layout" label="户型" rules={[{ required: true }]}>
            <RoomLayoutPicker />
          </Form.Item>
          <Form.Item name="area" label="面积（㎡）">
            <NumberInput min={0} />
          </Form.Item>
          <Form.Item name="floor" label="楼层">
            <NumberInput digits={0} />
          </Form.Item>
          <Form.Item name="targetRent" label="目标租金">
            <NumberInput min={0} />
          </Form.Item>
          <Form.Item name="furnishings" label="配置">
            <Selector multiple options={furnishingOptions} />
          </Form.Item>
          <Form.Item name="status" label="状态">
            <Selector options={statusOptions} />
          </Form.Item>
        </Form>
      )}
    </FormSheet>
  );
}
