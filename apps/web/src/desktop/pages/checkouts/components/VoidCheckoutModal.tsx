import { App, Form, Input, Modal } from 'antd';
import { useCheckoutsControllerVoid } from '@rental-hub/api-client';
import { useErrorMessage } from '../../../lib/http';

interface VoidCheckoutModalProps {
  checkoutId: string;
  open: boolean;
  onCancel: () => void;
  onSuccess: () => void;
}

/** 作废结算后恢复合同及房态，保留原结算单 */
export default function VoidCheckoutModal({
  checkoutId,
  open,
  onCancel,
  onSuccess,
}: VoidCheckoutModalProps) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<{ reason: string }>();

  const voidMutation = useCheckoutsControllerVoid({
    mutation: {
      onSuccess: () => {
        message.success('结算已作废，可以重新办理退房');
        form.resetFields();
        onSuccess();
      },
      onError: showError,
    },
  });

  return (
    <Modal
      title="作废结算"
      open={open}
      onCancel={onCancel}
      onOk={() => form.submit()}
      confirmLoading={voidMutation.isPending}
      destroyOnHidden
      okText="✓ 确认作废"
      cancelText="取消"
    >
      <div className="ux-note" style={{ marginBottom: 14 }}>
        作废后恢复合同和房态，保留原验收单与结算单，可以重新办理退房。
      </div>
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        onFinish={(values) => {
          voidMutation.mutate({
            id: checkoutId,
            data: { reason: values.reason },
          });
        }}
      >
        <Form.Item
          name="reason"
          label="作废原因（必填，留痕）"
          rules={[{ required: true, message: '请输入作废原因' }]}
        >
          <Input.TextArea rows={3} placeholder="请输入作废原因" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
