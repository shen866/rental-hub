import { App, Form, Input, Modal } from 'antd';
import { useBillsControllerWriteOff } from '@rental-hub/api-client';
import type { Bill } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

/** 核销弹窗：确认收不回的尾账，转「已核销」后不再计入未收 */
export function WriteOffBillModal({
  bill,
  onClose,
  onSaved,
}: {
  bill: Bill | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<{ note: string }>();

  const writeOffMutation = useBillsControllerWriteOff({
    mutation: {
      onSuccess: () => {
        message.success('核销成功');
        onClose();
        onSaved();
      },
      onError: showError,
    },
  });

  const handleOk = async () => {
    if (!bill) return;
    const values = await form.validateFields();
    writeOffMutation.mutate({
      id: bill.id,
      data: { note: values.note },
    });
  };

  return (
    <Modal
      title="核销账单"
      open={bill !== null}
      onCancel={onClose}
      onOk={() => {
        void handleOk();
      }}
      confirmLoading={writeOffMutation.isPending}
      destroyOnHidden
      okText="✓ 确认核销"
      cancelText="取消"
    >
      <div className="ux-note" style={{ marginBottom: 12 }}>
        核销用于确认收不回的尾账，账单将转为「已核销」，不再计入未收。
      </div>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="note"
          label="核销原因"
          rules={[{ required: true, message: '请输入核销原因' }]}
        >
          <Input.TextArea rows={3} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
