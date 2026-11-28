import { Form, InputNumber, Modal, Select, Typography } from 'antd';
import {
  useUsersControllerListOptions,
  workOrderActions,
  type CompleteWorkOrderDto,
  type WorkOrderAction,
  type WorkOrderDto,
} from '@rental-hub/api-client';

type Values = CompleteWorkOrderDto & { assigneeId?: string };

/** 收集负责人流转或执行完成产生的支出。 */
export default function WorkOrderActionModal({
  mode,
  order,
  pending,
  onClose,
  onTransfer,
  onComplete,
}: {
  mode: Extract<WorkOrderAction, 'transfer' | 'complete'>;
  order: WorkOrderDto;
  pending: boolean;
  onClose: () => void;
  onTransfer: (assigneeId: string) => void;
  onComplete: (data: CompleteWorkOrderDto) => void;
}) {
  const [form] = Form.useForm<Values>();
  const members = useUsersControllerListOptions();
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
        initialValues={{
          assigneeId: order.assigneeId,
          cost: order.cost ?? undefined,
        }}
        onFinish={({ assigneeId, cost }) => {
          if (pending) return;
          if (mode === 'transfer' && assigneeId) onTransfer(assigneeId);
          if (mode === 'complete') onComplete({ cost });
        }}
      >
        {mode === 'transfer' ? (
          <Form.Item
            name="assigneeId"
            label="当前负责人"
            rules={[{ required: true }]}
          >
            <Select
              loading={members.isLoading}
              showSearch={{ optionFilterProp: 'label' }}
              options={(members.data?.data ?? []).map(({ id, username }) => ({
                value: id,
                label: username,
              }))}
              notFoundContent={
                members.isError ? '成员加载失败' : '没有可选择的成员'
              }
            />
          </Form.Item>
        ) : (
          <Form.Item
            name="cost"
            label="工单支出（元）"
            rules={[{ required: true }]}
          >
            <InputNumber min={0} precision={2} style={{ width: '100%' }} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
