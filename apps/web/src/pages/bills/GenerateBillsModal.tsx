import { App, DatePicker, Form, Modal, Select } from 'antd';
import type { Dayjs } from 'dayjs';
import { useBillsControllerGenerate } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

interface GenerateFormValues {
  leaseId?: string;
  today?: Dayjs;
}

/** 生成账单弹窗：指定租约或全部生效租约，幂等生成 */
export function GenerateBillsModal({
  open,
  leaseOptions,
  onClose,
  onSaved,
}: {
  open: boolean;
  leaseOptions: Array<{ value: string; label: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<GenerateFormValues>();

  const generateMutation = useBillsControllerGenerate({
    mutation: {
      onSuccess: () => {
        message.success('账单生成完成');
        onClose();
        onSaved();
      },
      onError: showError,
    },
  });

  const handleGenerate = async () => {
    const values = await form.validateFields();
    generateMutation.mutate({
      data: {
        leaseId: values.leaseId,
        today: values.today?.format('YYYY-MM-DD'),
      },
    });
  };

  return (
    <Modal
      title="生成账单"
      open={open}
      onCancel={onClose}
      onOk={() => {
        void handleGenerate();
      }}
      confirmLoading={generateMutation.isPending}
      destroyOnHidden
      okText="✓ 生成"
      cancelText="取消"
    >
      <div className="ux-note" style={{ marginBottom: 12 }}>
        生成是幂等的：重复执行不会重复出账。不选租约时为所有租约生成到期账单。
      </div>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item name="leaseId" label="租约（可选）">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="不选则为全部租约生成"
            options={leaseOptions}
          />
        </Form.Item>
        <Form.Item name="today" label="出账基准日（可选）">
          <DatePicker style={{ width: '100%' }} placeholder="默认今天" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
