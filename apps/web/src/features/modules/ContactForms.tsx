import { Form, Input, TextArea, Toast } from 'antd-mobile';
import {
  useLandlordsControllerCreate,
  useTenantsControllerCreate,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';
import { phoneRule, required } from '../../lib/validation';

const initialDraft = {
  name: '',
  phone: '',
  idNumber: '',
  bankName: '',
  bankAccount: '',
  note: '',
};

type ContactDraft = typeof initialDraft;
const optionalText = (value: string) => value.trim() || undefined;

export default function ContactForm({
  type,
  open,
  onClose,
  onSaved,
}: {
  type: '租客' | '房东';
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<ContactDraft>();
  const handleSaved = (label: string) => {
    Toast.show(`${label}已创建`);
    form.resetFields();
    onSaved();
    onClose();
  };
  const createTenant = useTenantsControllerCreate({
    mutation: {
      onSuccess: () => handleSaved('租客'),
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const createLandlord = useLandlordsControllerCreate({
    mutation: {
      onSuccess: () => handleSaved('房东'),
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const handleSubmit = (draft: ContactDraft) => {
    const common = {
      name: draft.name.trim(),
      phone: draft.phone,
      idNumber: optionalText(draft.idNumber),
      note: optionalText(draft.note),
    };
    if (type === '租客') {
      createTenant.mutate({ data: common });
      return;
    }
    createLandlord.mutate({
      data: {
        ...common,
        bankName: optionalText(draft.bankName),
        bankAccount: optionalText(draft.bankAccount),
      },
    });
  };

  const saving = createTenant.isPending || createLandlord.isPending;
  return (
    <FormSheet
      open={open}
      form={form}
      title={`新建${type}档案`}
      subtitle={type === '租客' ? 'TENANT' : 'LANDLORD'}
      submitText={`创建${type}`}
      loading={saving}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialDraft}
        onFinish={handleSubmit}
      >
        <Form.Item name="name" label="姓名" rules={[required('请输入姓名')]}>
          <Input maxLength={50} />
        </Form.Item>
        <Form.Item
          name="phone"
          label="手机号"
          rules={[required('请输入手机号'), phoneRule]}
        >
          <Input type="tel" maxLength={11} placeholder="11 位手机号" />
        </Form.Item>
        <Form.Item name="idNumber" label="证件号码">
          <Input maxLength={30} placeholder="选填" />
        </Form.Item>
        {type === '房东' && (
          <>
            <Form.Item name="bankName" label="开户银行">
              <Input maxLength={100} placeholder="选填" />
            </Form.Item>
            <Form.Item
              name="bankAccount"
              label="银行账号"
              rules={[
                { pattern: /^\d{8,32}$/, message: '银行账号须为 8–32 位数字' },
              ]}
            >
              <Input type="tel" maxLength={32} placeholder="选填" />
            </Form.Item>
          </>
        )}
        <Form.Item name="note" label="备注">
          <TextArea rows={2} maxLength={500} placeholder="选填" />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
