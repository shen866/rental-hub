import { App, Form, Input, InputNumber, Modal, Typography } from 'antd';
import {
  useExpensesControllerRecordUtilityBill,
  type Expense,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

/** 房东直缴水电账单录入表单 */
interface UtilityBillFormValues {
  waterAmount: number;
  powerAmount: number;
  note?: string;
}

/** 房东直缴（LANDLORD_BILL）待录账应付：按房东账单实报录入水电金额，PENDING→待支付 */
export function UtilityBillModal({
  expense,
  onClose,
  onRecorded,
}: {
  expense: Expense | null;
  onClose: () => void;
  onRecorded: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<UtilityBillFormValues>();

  const recordMutation = useExpensesControllerRecordUtilityBill({
    mutation: {
      onSuccess: () => {
        message.success('水电账单已录入');
        onClose();
        onRecorded();
      },
      onError: showError,
    },
  });

  const handleOk = () => {
    if (!expense) return;
    form
      .validateFields()
      .then((values) => {
        recordMutation.mutate({
          id: expense.id,
          data: {
            waterAmount: values.waterAmount,
            powerAmount: values.powerAmount,
            ...(values.note ? { note: values.note } : {}),
          },
        });
      })
      .catch(() => undefined);
  };

  return (
    <Modal
      title="录入水电账单"
      open={expense !== null}
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={recordMutation.isPending}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        按房东提供的水电账单实报实销，录入后该应付转为待支付。
      </Typography.Paragraph>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="waterAmount"
          label="水费金额"
          rules={[{ required: true, message: '请输入水费金额' }]}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="powerAmount"
          label="电费金额"
          rules={[{ required: true, message: '请输入电费金额' }]}
        >
          <InputNumber min={0} precision={2} style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} maxLength={200} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
