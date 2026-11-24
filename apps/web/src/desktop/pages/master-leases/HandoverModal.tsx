import { Form, Input, Modal, Typography } from 'antd';
import {
  useMasterLeasesControllerHandover,
  type ManagementHandoverDto,
} from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

/** 确认即交割，以当天在住租约和财务事实留档。 */
export default function HandoverModal({
  id,
  recipient,
  onClose,
  onSaved,
}: {
  id: string;
  recipient?: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [form] = Form.useForm<ManagementHandoverDto>();
  const mutation = useMasterLeasesControllerHandover({
    mutation: {
      onError: useErrorMessage(),
      onSuccess: async () => {
        await onSaved();
        onClose();
      },
    },
  });
  return (
    <Modal
      open
      title="办理公寓交割"
      okText="确认交割并停止出账"
      confirmLoading={mutation.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
    >
      <Typography.Paragraph>
        确认后由接手房东自行管理。系统保留在住租约、押金余额和已出账明细，并停止后续出账。
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ recipient }}
        onFinish={(data) => mutation.mutate({ id, data })}
      >
        <Form.Item
          name="recipient"
          label="接手房东"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="note" label="交割约定">
          <Input.TextArea
            maxLength={2000}
            placeholder="记录欠租、预收租金和押金由谁承接"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
