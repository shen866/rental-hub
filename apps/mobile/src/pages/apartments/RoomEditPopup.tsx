import { Button, Form, Input, Popup, Selector, Toast } from 'antd-mobile';
import { useRoomsControllerUpdate, type Room } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';

interface RoomFormValues {
  roomNo: string;
  layout: string;
  area?: string;
  floor?: string;
  targetRent?: string;
  furnishings: string[];
}

const furnishingOptions = [
  '床',
  '衣柜',
  '空调',
  '洗衣机',
  '冰箱',
  '热水器',
  '宽带',
].map((value) => ({ label: value, value }));

/** 编辑房间资料；评估阶段仅维护硬件信息，不涉及租金与经营状态。 */
export default function RoomEditPopup({
  room,
  hardwareOnly,
  onClose,
  onSaved,
}: {
  room: Room | null;
  hardwareOnly: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const mutation = useRoomsControllerUpdate({
    mutation: {
      onSuccess: () => {
        Toast.show({ icon: 'success', content: '房间资料已保存' });
        onSaved();
        onClose();
      },
      onError: (error) => {
        Toast.show({ icon: 'fail', content: getErrorMessage(error) });
      },
    },
  });

  const submit = (values: RoomFormValues) => {
    if (!room) return;
    mutation.mutate({
      id: room.id,
      data: {
        roomNo: values.roomNo.trim(),
        layout: values.layout.trim(),
        area: values.area ? Number(values.area) : undefined,
        floor: values.floor ? Number(values.floor) : undefined,
        furnishings: values.furnishings,
        targetRent: hardwareOnly
          ? undefined
          : values.targetRent
            ? Number(values.targetRent)
            : undefined,
      },
    });
  };

  return (
    <Popup
      visible={Boolean(room)}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName="bottom-sheet-body"
      showCloseButton
      destroyOnClose
    >
      <div className="form-popup">
        <h2 className="popup-title">编辑房间 {room?.roomNo}</h2>
        {room && (
          <Form
            initialValues={{
              roomNo: room.roomNo,
              layout: room.layout,
              area: room.area?.toString(),
              floor: room.floor?.toString(),
              targetRent: room.targetRent?.toString(),
              furnishings: room.furnishings ?? [],
            }}
            onFinish={submit}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={mutation.isPending}
              >
                保存
              </Button>
            }
          >
            <Form.Item
              name="roomNo"
              label="房间号"
              rules={[
                { required: true, whitespace: true, message: '请输入房间号' },
              ]}
            >
              <Input maxLength={30} />
            </Form.Item>
            <Form.Item
              name="layout"
              label="户型"
              rules={[
                { required: true, whitespace: true, message: '请输入户型' },
              ]}
            >
              <Input placeholder="例如：一室一厅" maxLength={50} />
            </Form.Item>
            <Form.Item name="area" label="面积（㎡）">
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
            <Form.Item name="floor" label="楼层">
              <Input type="number" inputMode="numeric" />
            </Form.Item>
            <Form.Item name="furnishings" label="家具家电">
              <Selector
                className="mobile-selector"
                multiple
                options={furnishingOptions}
              />
            </Form.Item>
            {!hardwareOnly && (
              <Form.Item name="targetRent" label="目标租金（元/月）">
                <Input type="number" inputMode="decimal" min={0} />
              </Form.Item>
            )}
          </Form>
        )}
      </div>
    </Popup>
  );
}
