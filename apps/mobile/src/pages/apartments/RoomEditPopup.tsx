import { Button, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { useRoomsControllerUpdate, type Room } from '@rental-hub/api-client';
import { getErrorMessage } from '../../lib/format';
import { DEFAULT_ROOM_LAYOUT } from '../../lib/room';

interface RoomFormValues {
  roomNo: string;
  layout?: string[];
  area?: string;
  floor?: number[];
  targetRent?: string;
  furnishings: string[];
}

const roomLayouts = ['一居室', '两居室', '三居室'];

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
  floors,
  hardwareOnly,
  onClose,
  onSaved,
}: {
  room: Room | null;
  floors: number[];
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
  const storedLayout = room?.layout?.trim();
  const currentLayout = (storedLayout || DEFAULT_ROOM_LAYOUT)
    .replace(
      /^([一二两三四五六七八九十\d]+)室[一二两三四五六七八九十\d]+厅$/,
      '$1居室',
    )
    .replace(/^二居室$/, '两居室');
  const currentFloor = room?.floor;
  const knownFloors = currentFloor == null ? floors : [...floors, currentFloor];
  const floorOptions = [...new Set(knownFloors.length ? knownFloors : [1])]
    .sort((a, b) => a - b)
    .map((value) => ({ label: `${value} 层`, value }));

  const submit = (values: RoomFormValues) => {
    if (!room || mutation.isPending) return;
    const selectedLayout = values.layout?.[0] ?? DEFAULT_ROOM_LAYOUT;
    mutation.mutate({
      id: room.id,
      data: {
        roomNo: values.roomNo.trim(),
        layout:
          storedLayout && selectedLayout === currentLayout
            ? undefined
            : selectedLayout,
        area: values.area ? Number(values.area) : undefined,
        floor: values.floor?.[0],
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
              layout: [currentLayout],
              area: room.area?.toString(),
              floor: room.floor == null ? [] : [room.floor],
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
                disabled={mutation.isPending}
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
            <Form.Item name="layout" label="户型（可选）">
              <Selector
                aria-label="户型"
                options={[
                  ...new Set([
                    ...roomLayouts,
                    currentLayout,
                    DEFAULT_ROOM_LAYOUT,
                  ]),
                ].map((value) => ({ label: value, value }))}
              />
            </Form.Item>
            <Form.Item name="area" label="面积（㎡）">
              <Input type="number" inputMode="decimal" min={0} />
            </Form.Item>
            <Form.Item name="floor" label="楼层">
              <Selector aria-label="楼层" options={floorOptions} />
            </Form.Item>
            <Form.Item name="furnishings" label="家具家电">
              <Selector multiple options={furnishingOptions} />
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
