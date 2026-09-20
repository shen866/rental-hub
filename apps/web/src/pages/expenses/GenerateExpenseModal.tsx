import { App, Form, Modal, Select, Typography } from 'antd';
import { useExpensesControllerGenerate } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

interface GenerateFormValues {
  masterLeaseId?: string;
}

/** 生成应付弹窗：按拿房合同生成到期应付（幂等，可重复执行） */
export function GenerateExpenseModal({
  open,
  masterLeaseOptions,
  onClose,
  onGenerated,
}: {
  open: boolean;
  masterLeaseOptions: { label: string; value: string }[];
  onClose: () => void;
  onGenerated: () => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [form] = Form.useForm<GenerateFormValues>();

  const generateMutation = useExpensesControllerGenerate({
    mutation: {
      onSuccess: () => {
        message.success('应付生成完成');
        onClose();
        onGenerated();
      },
      onError: showError,
    },
  });

  const handleOk = () => {
    form
      .validateFields()
      .then((values) => {
        generateMutation.mutate({
          data: {
            ...(values.masterLeaseId
              ? { masterLeaseId: values.masterLeaseId }
              : {}),
          },
        });
      })
      .catch(() => undefined);
  };

  return (
    <Modal
      title="生成应付"
      open={open}
      onOk={handleOk}
      onCancel={onClose}
      confirmLoading={generateMutation.isPending}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        按拿房合同生成到期应付，操作幂等，可重复执行；自动应用免租期与递增公式。
      </Typography.Paragraph>
      <Form form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="masterLeaseId"
          label="拿房合同"
          extra="不选则对全部生效中的拿房合同生成"
        >
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="请选择拿房合同"
            options={masterLeaseOptions}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
