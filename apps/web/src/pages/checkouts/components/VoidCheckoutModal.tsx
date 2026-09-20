import { App, Form, Input, Modal } from 'antd';
import { useCheckoutsControllerVoid } from '@rental-hub/api-client';
import { useErrorMessage } from '../../../lib/http';

interface VoidCheckoutModalProps {
  checkoutId: string;
  open: boolean;
  confirmLoading?: boolean;
  onCancel: () => void;
  onSuccess: () => void;
}

/** 作废结算（重算）：作废后租约/合同回退，可重新发起退租/退房 */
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
        message.success('结算已作废，租约/合同已回退，可重新结算');
        form.resetFields();
        onSuccess();
      },
      onError: showError,
    },
  });

  return (
    <Modal
      title="作废结算（重算）"
      open={open}
      onCancel={onCancel}
      onOk={() => form.submit()}
      confirmLoading={voidMutation.isPending}
      destroyOnHidden
      okText="✓ 确认作废"
      cancelText="取消"
    >
      <div className="ux-note" style={{ marginBottom: 14 }}>
        作废后结算单与验收单置为已作废并留痕；租约/合同回退至结算前状态、房间回退占用；
        之后可重新发起退租/退房生成新的结算单。已发生的收款与押金清算流水保留留痕。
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
