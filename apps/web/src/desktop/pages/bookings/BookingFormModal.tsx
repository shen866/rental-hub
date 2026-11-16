import { Button, Form, Input, Modal } from 'antd';
import type { CreateBookingDto } from '@rental-hub/api-client';

/** 录入独立预订所需的联系方式和意向信息。 */
export default function BookingFormModal({
  pending,
  onClose,
  onSubmit,
}: {
  pending: boolean;
  onClose: () => void;
  onSubmit: (data: CreateBookingDto) => void;
}) {
  return (
    <Modal
      open
      title="新增预订"
      onCancel={pending ? undefined : onClose}
      closable={!pending}
      mask={{ closable: !pending }}
      footer={null}
    >
      <Form layout="vertical" onFinish={onSubmit}>
        <Form.Item
          name="contactName"
          label="联系人"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="phone" label="联系电话">
          <Input type="tel" maxLength={40} />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input.TextArea
            rows={3}
            maxLength={500}
            placeholder="可填写意向公寓、房型或入住时间"
          />
        </Form.Item>
        <Button type="primary" htmlType="submit" loading={pending}>
          保存
        </Button>
      </Form>
    </Modal>
  );
}
