import { Button, Form, Input, Toast } from 'antd-mobile';
import { AddOutline, DeleteOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useApartmentsControllerBatchCreateRooms } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

const emptyRoom = () => ({
  roomNo: '',
  layout: '',
  area: '',
  floor: '',
  targetRent: '',
});

const optionalNumber = (value: string) =>
  value.trim() ? Number(value) : undefined;

/** 校验并转换房间草稿，避免向批量接口提交不完整行。 */
function toRoomPayload(rows: ReturnType<typeof emptyRoom>[]) {
  if (rows.some((room) => !room.roomNo.trim() || !room.layout.trim())) {
    Toast.show('请填写每个房间的房号和户型');
    return null;
  }
  const roomNumbers = rows.map((room) => room.roomNo.trim());
  if (new Set(roomNumbers).size !== roomNumbers.length) {
    Toast.show('同一批次的房号不能重复');
    return null;
  }
  return rows.map((room) => ({
    roomNo: room.roomNo.trim(),
    layout: room.layout.trim(),
    area: optionalNumber(room.area),
    floor: optionalNumber(room.floor),
    targetRent: optionalNumber(room.targetRent),
  }));
}

/** 提供可逐条增删的多行房间录入，并调用公寓批量创建接口。 */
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
  const [rows, setRows] = useState([emptyRoom()]);
  const createRooms = useApartmentsControllerBatchCreateRooms({
    mutation: {
      onSuccess() {
        Toast.show('房间已创建，重复房号已由系统跳过');
        setRows([emptyRoom()]);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  /** 只更新指定行的指定字段，保留其他房间草稿。 */
  const updateRoom = (
    index: number,
    key: keyof ReturnType<typeof emptyRoom>,
    value: string,
  ) => {
    setRows((current) =>
      current.map((room, roomIndex) =>
        roomIndex === index ? { ...room, [key]: value } : room,
      ),
    );
  };

  /** 校验所有录入行后，一次提交到当前公寓的批量房间接口。 */
  const handleSubmit = () => {
    const rooms = toRoomPayload(rows);
    if (!rooms) return;
    createRooms.mutate({ id: apartmentId, data: { rooms } });
  };

  return (
    <FormSheet
      open={open}
      title="逐行录入房间资料"
      subtitle="批量创建房间"
      submitText={`创建 ${rows.length} 个房间`}
      loading={createRooms.isPending}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      {rows.map((room, index) => (
        <section className="room-draft" key={index}>
          <div className="room-draft-heading">
            <strong>房间 {index + 1}</strong>
            <Button
              fill="none"
              size="mini"
              aria-label={`删除房间 ${index + 1}`}
              disabled={rows.length === 1}
              onClick={() =>
                setRows((current) =>
                  current.filter((_, roomIndex) => roomIndex !== index),
                )
              }
            >
              <DeleteOutline />
            </Button>
          </div>
          <Form layout="vertical">
            <div className="form-two">
              <Form.Item label="房号" required>
                <Input
                  value={room.roomNo}
                  placeholder="例如 301"
                  onChange={(value) => updateRoom(index, 'roomNo', value)}
                />
              </Form.Item>
              <Form.Item label="户型" required>
                <Input
                  value={room.layout}
                  placeholder="例如 一室一厅"
                  onChange={(value) => updateRoom(index, 'layout', value)}
                />
              </Form.Item>
            </div>
            <div className="form-two">
              <Form.Item label="面积（㎡）">
                <Input
                  type="number"
                  min={0}
                  value={room.area}
                  onChange={(value) => updateRoom(index, 'area', value)}
                />
              </Form.Item>
              <Form.Item label="楼层">
                <Input
                  type="number"
                  value={room.floor}
                  onChange={(value) => updateRoom(index, 'floor', value)}
                />
              </Form.Item>
            </div>
            <Form.Item label="目标租金（元/月）">
              <Input
                type="number"
                min={0}
                value={room.targetRent}
                onChange={(value) => updateRoom(index, 'targetRent', value)}
              />
            </Form.Item>
          </Form>
        </section>
      ))}
      <Button
        block
        fill="outline"
        onClick={() => setRows((current) => [...current, emptyRoom()])}
      >
        <AddOutline /> 添加一行
      </Button>
    </FormSheet>
  );
}
