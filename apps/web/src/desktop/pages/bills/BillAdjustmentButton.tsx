import { useState } from 'react';
import { App, Button, Form, Input, InputNumber, Modal } from 'antd';
import { useBillsControllerAdjust, type Bill } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

/** 金额调整显示原额并要求原因；使用用户打开时的版本拒绝覆盖并发修改。 */
export function BillAdjustmentButton({
  bill,
  onSuccess,
}: {
  bill: Bill;
  onSuccess: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const mutation = useBillsControllerAdjust({
    mutation: {
      onSuccess: () => {
        message.success('调整已保存，多收金额请登记退款');
        setOpen(false);
        onSuccess();
      },
      onError: useErrorMessage(),
    },
  });
  return (
    <>
      <Button
        size="small"
        onClick={() => {
          form.resetFields();
          setOpen(true);
        }}
      >
        调整金额
      </Button>
      <Modal
        title="调整账单金额"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={mutation.isPending}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values: { reason: string; amount: number }) => {
            mutation.mutate({
              id: bill.id,
              data: {
                revision: bill.revision,
                reason: values.reason,
                amount: values.amount,
              },
            });
          }}
        >
          <Form.Item
            name="amount"
            label={`${bill.name}（原额 ${bill.totalAmount} 元）`}
            initialValue={bill.totalAmount}
            rules={[{ required: true }]}
          >
            <InputNumber min={0} precision={2} />
          </Form.Item>
          <Form.Item
            name="reason"
            label="调整原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input.TextArea maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
