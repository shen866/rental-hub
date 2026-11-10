import { Button, Form, Input, Toast } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useApartmentsControllerBatchCreateRooms } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import RoomLayoutPicker from '../../components/RoomLayoutPicker';
import { errorMessage } from '../../lib/format';
import { PERMISSIONS, usePermission } from '../../auth/permissions';
import {
  integerRule,
  nonNegativeNumber,
  positiveNumber,
  required,
} from '../../lib/validation';

type RoomDraft = {
  roomNo: string;
  layout: string;
  area?: number | null;
  floor?: number | null;
  targetRent?: number | null;
};

type RoomsDraft = { rooms: RoomDraft[] };

const emptyRoom = (): RoomDraft => ({
  roomNo: '',
  layout: '',
  area: null,
  floor: null,
  targetRent: null,
});

export default function RoomBatchForm({
  apartmentId,
  open,
  onClose,
  onSaved,
}: {
  apartmentId: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RoomsDraft>();
  const [rowIds, setRowIds] = useState([0]);
  const createRooms = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess() {
        Toast.show('房间已创建，重复房号已由系统跳过');
        form.setFieldsValue({ rooms: [emptyRoom()] });
        setRowIds([0]);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const addRoom = () => {
    const rooms = form.getFieldValue('rooms') as RoomDraft[];
    form.setFieldsValue({ rooms: [...rooms, emptyRoom()] });
    setRowIds((current) => [...current, Math.max(...current) + 1]);
  };

  const removeRoom = (index: number) => {
    const rooms = form.getFieldValue('rooms') as RoomDraft[];
    form.setFieldsValue({
      rooms: rooms.filter((_, roomIndex) => roomIndex !== index),
    });
    setRowIds((current) =>
      current.filter((_, roomIndex) => roomIndex !== index),
    );
  };

  const handleSubmit = ({ rooms }: RoomsDraft) => {
    createRooms.mutate({
      id: apartmentId,
      data: {
        rooms: rooms.map((room) => ({
          ...room,
          roomNo: room.roomNo.trim(),
          layout: room.layout.trim(),
          area: room.area ?? undefined,
          floor: room.floor ?? undefined,
          targetRent: room.targetRent ?? undefined,
        })),
      },
    });
  };

  const can = usePermission();
  if (!can(PERMISSIONS.roomManage)) return null;
  return (
    <FormSheet
      open={open}
      form={form}
      title="逐行录入房间资料"
      subtitle="批量创建房间"
      submitText={`创建 ${rowIds.length} 个房间`}
      loading={createRooms.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{ rooms: [emptyRoom()] }}
        onFinish={handleSubmit}
      >
        {rowIds.map((rowId, index) => (
          <section className="room-draft" key={rowId}>
            <div className="room-draft-heading">
              <strong>房间 {index + 1}</strong>
              <Button
                fill="none"
                size="mini"
                aria-label={`删除房间 ${index + 1}`}
                disabled={rowIds.length === 1}
                onClick={() => removeRoom(index)}
              >
                <DeleteOutline />
              </Button>
            </div>
            <div className="form-two">
              <Form.Item
                name={['rooms', index, 'roomNo']}
                label="房号"
                rules={[
                  required('请输入房号'),
                  {
                    validator: (_rule, value: string) => {
                      const rooms =
                        (form.getFieldValue('rooms') as RoomDraft[]) ?? [];
                      const duplicate = rooms.some(
                        (room, roomIndex) =>
                          roomIndex !== index &&
                          room.roomNo.trim() === value?.trim(),
                      );
                      return duplicate
                        ? Promise.reject(new Error('同一批次的房号不能重复'))
                        : Promise.resolve();
                    },
                  },
                ]}
              >
                <Input placeholder="例如 301" maxLength={30} />
              </Form.Item>
              <Form.Item
                name={['rooms', index, 'layout']}
                label="户型"
                rules={[required('请选择户型')]}
              >
                <RoomLayoutPicker />
              </Form.Item>
            </div>
            <div className="form-two">
              <Form.Item
                name={['rooms', index, 'area']}
                label="面积（㎡）"
                rules={[positiveNumber('面积须大于 0')]}
              >
                <NumberInput ariaLabel={`房间 ${index + 1} 面积`} />
              </Form.Item>
              <Form.Item
                name={['rooms', index, 'floor']}
                label="楼层"
                rules={[integerRule]}
              >
                <NumberInput digits={0} ariaLabel={`房间 ${index + 1} 楼层`} />
              </Form.Item>
            </div>
            <Form.Item
              name={['rooms', index, 'targetRent']}
              label="目标租金（元/月）"
              rules={[nonNegativeNumber('目标租金不能小于 0')]}
            >
              <NumberInput ariaLabel={`房间 ${index + 1} 目标租金`} />
            </Form.Item>
          </section>
        ))}
      </Form>
      <Button block fill="outline" onClick={addRoom}>
        <AddOutline /> 添加一行
      </Button>
    </FormSheet>
  );
}
