import { Form, TextArea } from 'antd-mobile';
import FormSheet from './FormSheet';

/** 统一危险操作确认，按业务要求收集操作原因并展示提交状态。 */
export default function ConfirmSheet({
  open,
  title,
  description,
  reasonRequired,
  loading,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  reasonRequired?: boolean;
  loading?: boolean;
  onClose: () => void;
  onConfirm: (reason?: string) => void;
}) {
  const [form] = Form.useForm<{ reason?: string }>();
  return (
    <FormSheet
      open={open}
      form={form}
      title={title}
      submitText="确认操作"
      loading={loading}
      onClose={onClose}
    >
      <p>{description}</p>
      <Form
        form={form}
        layout="vertical"
        onFinish={({ reason }: { reason?: string }) => {
          onConfirm(reason?.trim() || undefined);
          form.resetFields();
        }}
      >
        {reasonRequired && (
          <Form.Item
            name="reason"
            label="操作原因"
            rules={[
              { required: true, whitespace: true, message: '请填写原因' },
            ]}
          >
            <TextArea rows={3} maxLength={1000} />
          </Form.Item>
        )}
      </Form>
    </FormSheet>
  );
}
