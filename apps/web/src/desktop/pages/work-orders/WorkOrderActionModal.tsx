import { Form, Input, InputNumber, Modal, Select, Typography } from 'antd';
import {
  workOrderActions,
  type CompleteWorkOrderDto,
  type WorkOrderAction,
  type WorkOrderDto,
} from '@rental-hub/api-client';

type Values = CompleteWorkOrderDto & { assignee?: string };

/** 展示当前工单并收集派单或完工费用所需信息。 */
export default function WorkOrderActionModal({
  mode,
  order,
  pending,
  onClose,
  onAssign,
  onComplete,
}: {
  mode: Extract<WorkOrderAction, 'assign' | 'complete'>;
  order: WorkOrderDto;
  pending: boolean;
  onClose: () => void;
  onAssign: (assignee: string) => void;
  onComplete: (data: CompleteWorkOrderDto) => void;
}) {
  const [form] = Form.useForm<Values>();
  const cost = Form.useWatch('cost', form) ?? 0;
  const title = workOrderActions[mode];
  return (
    <Modal
      title={title}
      open
      closable={!pending}
      mask={{ closable: !pending }}
      onCancel={pending ? undefined : onClose}
      cancelButtonProps={{ disabled: pending }}
      onOk={() => form.submit()}
      okText={title}
      confirmLoading={pending}
    >
      <Typography.Paragraph type="secondary">
        {order.description}
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        disabled={pending}
        initialValues={{ cost: 0, costBearer: 'LANDLORD' }}
        onFinish={({ assignee, cost, costBearer }) => {
          if (pending) return;
          if (mode === 'assign' && assignee) onAssign(assignee);
          if (mode === 'complete')
            onComplete({ cost, costBearer: cost ? costBearer : undefined });
        }}
      >
        {mode === 'assign' ? (
          <Form.Item
            name="assignee"
            label="执行人"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input maxLength={100} />
          </Form.Item>
        ) : (
          <>
            <Form.Item
              name="cost"
              label="完工费用（元）"
              rules={[{ required: true }]}
            >
              <InputNumber min={0} precision={2} style={{ width: '100%' }} />
            </Form.Item>
            {cost > 0 && (
              <Form.Item
                name="costBearer"
                label="费用承担方"
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    { value: 'LANDLORD', label: '我来承担（记支出）' },
                    { value: 'TENANT', label: '租客承担（记应收）' },
                  ]}
                />
              </Form.Item>
            )}
          </>
        )}
      </Form>
    </Modal>
  );
}
