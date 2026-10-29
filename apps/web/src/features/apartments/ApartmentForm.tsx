import { Form, Input, Toast } from 'antd-mobile';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { errorMessage } from '../../lib/format';
import { integerRule, required } from '../../lib/validation';
import { PERMISSIONS, usePermission } from '../../auth/permissions';

type ApartmentDraft = {
  name: string;
  address: string;
  floors: number;
};

const initialDraft: ApartmentDraft = { name: '', address: '', floors: 1 };

export default function ApartmentForm({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<ApartmentDraft>();
  const create = useApartmentsControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('公寓已创建');
        form.resetFields();
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const handleSubmit = (draft: ApartmentDraft) => {
    create.mutate({
      data: {
        name: draft.name.trim(),
        address: draft.address.trim(),
        floors: draft.floors,
      },
    });
  };

  const can = usePermission();
  if (!can(PERMISSIONS.apartmentManage)) return null;
  return (
    <FormSheet
      open={open}
      form={form}
      title="录入基础资料"
      subtitle="新增公寓"
      submitText="创建公寓"
      loading={create.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialDraft}
        onFinish={handleSubmit}
      >
        <Form.Item
          name="name"
          label="公寓名称"
          rules={[required('请输入公寓名称')]}
        >
          <Input placeholder="例如：云栖里" maxLength={100} />
        </Form.Item>
        <Form.Item
          name="address"
          label="详细地址"
          rules={[required('请输入详细地址')]}
        >
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item
          name="floors"
          label="楼层数量"
          rules={[required('请输入楼层数量'), integerRule]}
        >
          <NumberInput min={1} digits={0} ariaLabel="楼层数量" />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
