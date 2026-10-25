import { Form, Input, Toast } from 'antd-mobile';
import {
  useTenantsControllerCreate,
  type Tenant,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';
import { phoneRule, required } from '../../lib/validation';

const initialTenant = { name: '', phone: '', idNumber: '', note: '' };
type TenantDraft = typeof initialTenant;

export default function TenantForm({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (tenant: Tenant) => void;
}) {
  const { refresh } = useRentalData();
  const [form] = Form.useForm<TenantDraft>();
  const create = useTenantsControllerCreate({
    mutation: {
      async onSuccess(response) {
        await refresh();
        if (!response.data) {
          Toast.show('租客接口未返回新档案');
          return;
        }
        Toast.show('租客已创建');
        form.resetFields();
        onCreated(response.data);
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const handleSubmit = (draft: TenantDraft) => {
    create.mutate({
      data: {
        name: draft.name.trim(),
        phone: draft.phone,
        idNumber: draft.idNumber.trim() || undefined,
        note: draft.note.trim() || undefined,
      },
    });
  };

  return (
    <FormSheet
      open={open}
      form={form}
      title="新建租客"
      subtitle="无需离开租约表单"
      submitText="保存并选择租客"
      loading={create.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialTenant}
        onFinish={handleSubmit}
      >
        <Form.Item
          name="name"
          label="租客姓名"
          rules={[required('请输入租客姓名')]}
        >
          <Input placeholder="请输入姓名" maxLength={50} />
        </Form.Item>
        <Form.Item
          name="phone"
          label="手机号"
          rules={[required('请输入手机号'), phoneRule]}
        >
          <Input type="tel" maxLength={11} placeholder="11 位手机号" />
        </Form.Item>
        <Form.Item name="idNumber" label="身份证号">
          <Input maxLength={18} placeholder="选填" />
        </Form.Item>
        <Form.Item name="note" label="备注">
          <Input maxLength={500} placeholder="选填" />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
