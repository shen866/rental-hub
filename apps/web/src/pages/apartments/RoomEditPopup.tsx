import { CheckOutline } from 'antd-mobile-icons';
import { Input, Button, Form, Popup, Toast } from 'antd-mobile';
import { useRoomsControllerUpdate, type Room } from '@rental-hub/api-client';
import { amountRule } from '../../lib/amount-rule';
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import EntityPicker from '../../components/EntityPicker';
import { getErrorMessage } from '../../lib/format';
import RoomCountFields, {
  getRoomCountInputs,
  toRoomCounts,
  type RoomCountInputs,
} from './RoomCountFields';
import fieldStyles from '../../styles/fields.module.css';
import popupStyles from '../../styles/popup.module.css';

interface RoomFormValues extends RoomCountInputs {
  roomNo: string;
  floor?: string;
  area?: string;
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
    if (!room || mutation.isPending) return;
    mutation.mutate({
      id: room.id,
      data: {
        roomNo: values.roomNo.trim(),
        ...toRoomCounts(values),
        floor: values.floor ? Number(values.floor) : null,
        area: values.area ? Number(values.area) : null,
        furnishings: values.furnishings,
        targetRent: hardwareOnly
          ? undefined
          : values.targetRent
            ? Number(values.targetRent)
            : null,
      },
    });
  };

  return (
    <Popup
      visible={Boolean(room)}
      onMaskClick={onClose}
      onClose={onClose}
      bodyClassName={`${popupStyles.bottomSheetBody}`}
      destroyOnClose
    >
      <SheetFormLayout title={<>编辑房间 {room?.roomNo}</>} onClose={onClose}>
        {room && (
          <SheetForm
            initialValues={{
              roomNo: room.roomNo,
              ...getRoomCountInputs(room),
              floor: room.floor?.toString(),
              area: room.area?.toString(),
              targetRent: room.targetRent?.toString(),
              furnishings: room.furnishings ?? [],
            }}
            onFinish={submit}
            submitAction={
              <Button
                size="small"
                color="primary"
                type="submit"
                loading={mutation.isPending}
                disabled={mutation.isPending}
              >
                <CheckOutline aria-hidden="true" />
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
              <Input className={fieldStyles.fieldInput} maxLength={30} />
            </Form.Item>
            <RoomCountFields disabled={mutation.isPending} />
            <Form.Item name="area" label="面积（㎡）">
              <Input
                className={fieldStyles.fieldInput}
                type="number"
                inputMode="decimal"
                min={0}
              />
            </Form.Item>
            <Form.Item
              name="floor"
              label="楼层"
              rules={[{ pattern: /^-?\d+$/, message: '请输入整数楼层' }]}
            >
              <Input
                className={fieldStyles.fieldInput}
                type="number"
                step="1"
              />
            </Form.Item>
            <Form.Item name="furnishings" label="家具家电">
              <EntityPicker
                title="选择配套"
                multiple
                options={furnishingOptions}
              />
            </Form.Item>
            {!hardwareOnly && (
              <Form.Item
                name="targetRent"
                rules={[amountRule()]}
                label="目标租金（元/月）"
              >
                <Input
                  className={fieldStyles.fieldInput}

                  inputMode="decimal"
                />
              </Form.Item>
            )}
          </SheetForm>
        )}
      </SheetFormLayout>
    </Popup>
  );
}
