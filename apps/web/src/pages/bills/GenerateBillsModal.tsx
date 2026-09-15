import { App, Form, Modal, Select } from 'antd';
import { useBillsControllerGenerate } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

interface GenerateFormValues {
  leaseId?: string;
}

/** 生成账单弹窗：指定租约或全部生效租约，按各租约自身出账日补出未出账单 */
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
        按各租约自身出账日补出未出账单，可安全重复执行。不选租约时为所有生效租约生成。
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
      </Form>
    </Modal>
  );
}
