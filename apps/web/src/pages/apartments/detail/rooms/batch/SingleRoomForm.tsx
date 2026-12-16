import { Input, Toast } from 'antd-mobile';
import { useApartmentsControllerCreateRoom } from '@rental-hub/api-client';
import Form from '../../../../../components/Form';
import { getErrorMessage } from '../../../../../lib/format';

/** 在指定公寓新增自定义房号，保存后回到同一公寓的定价矩阵。 */
export default function SingleRoomForm({
  apartmentId,
  onSaved,
}: {
  apartmentId: string;
  onSaved: () => Promise<void>;
}) {
  const create = useApartmentsControllerCreateRoom({
    mutation: {
      onError: (error) => Toast.show(getErrorMessage(error)),
      onSuccess: async () => {
        await onSaved();
        Toast.show('已新增房间');
      },
    },
  });
  return (
    <Form
      className="-mx-4"
      onFinish={({ roomNo }: { roomNo: string }) =>
        !create.isPending &&
        create.mutate({ id: apartmentId, data: { roomNo: roomNo.trim() } })
      }
      footer={
        <Form.Submit
          block
          color="primary"
          loading={create.isPending}
          disabled={create.isPending}
        >
          保存房间
        </Form.Submit>
      }
    >
      <Form.Item
        name="roomNo"
        label="房间号"
        rules={[{ required: true, whitespace: true }]}
        description="适用于独立房号或自定义编号，保存后可设置目标月租。"
      >
        <Input
          className="field-input"
          placeholder="例如 301 或 A-101"
          maxLength={100}
          disabled={create.isPending}
        />
      </Form.Item>
    </Form>
  );
}
