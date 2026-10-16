import { App, Form, Input, Modal } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { useLandlordsControllerCreate } from '@rental-hub/api-client';
import { useErrorMessage } from '../../lib/http';

interface NewLandlordForm {
  name: string;
  phone: string;
  idNumber?: string;
  bankName?: string;
  bankAccount?: string;
  note?: string;
}

/** 添加新房东弹窗：创建成功后回传房东 id 供签约表单选中 */
export function NewLandlordModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (landlordId: string) => void;
}) {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<NewLandlordForm>();

  const createLandlordMutation = useLandlordsControllerCreate({
    mutation: {
      onSuccess: (resp) => {
        message.success('房东创建成功');
        onClose();
        form.resetFields();
        void queryClient.invalidateQueries({
          queryKey: ['/api/v1/staff/landlords'],
        });
        if (resp.status === 201) {
          onCreated(resp.data.id);
        }
      },
      onError: showError,
    },
  });

  const onCreate = async () => {
    const values = await form.validateFields();
    createLandlordMutation.mutate({ data: values });
  };

  return (
    <Modal
      title="添加新房东"
      open={open}
      onOk={() => void onCreate()}
      confirmLoading={createLandlordMutation.isPending}
      onCancel={() => {
        onClose();
        form.resetFields();
      }}
      destroyOnHidden
      width={480}
    >
      <Form<NewLandlordForm> form={form} layout="vertical" preserve={false}>
        <Form.Item
          name="name"
          label="姓名"
          rules={[{ required: true, message: '请输入姓名' }]}
        >
          <Input placeholder="请输入房东姓名或公司名" />
        </Form.Item>
        <Form.Item
          name="phone"
          label="电话"
          rules={[
            { required: true, message: '请输入电话' },
            { pattern: /^1\d{10}$/, message: '请输入 11 位手机号' },
          ]}
        >
          <Input placeholder="请输入手机号" maxLength={11} />
        </Form.Item>
        <Form.Item name="idNumber" label="身份证号">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="bankName" label="开户行">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="bankAccount" label="银行账号">
          <Input placeholder="选填" />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input.TextArea rows={2} placeholder="选填" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
