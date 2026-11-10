import { Form, Input, TextArea, Toast } from 'antd-mobile';
import {
  useLandlordsControllerUpdate,
  useTenantsControllerUpdate,
  type Landlord,
  type TenantListItemDto,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';
import { phoneRule, required } from '../../lib/validation';

type Contact = TenantListItemDto | Landlord;
type ContactDraft = {
  name: string;
  phone: string;
  idNumber: string;
  bankName: string;
  bankAccount: string;
  note: string;
};

/** 编辑租客或房东档案，保持两类接口各自的字段边界。 */
export default function ContactEditForm({
  type,
  contact,
  onClose,
  onSaved,
}: {
  type: '租客' | '房东';
  contact: Contact | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<ContactDraft>();
  const saved = () => {
    Toast.show(`${type}资料已保存`);
    onSaved();
    onClose();
  };
  const tenant = useTenantsControllerUpdate({
    mutation: {
      onSuccess: saved,
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const landlord = useLandlordsControllerUpdate({
    mutation: {
      onSuccess: saved,
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const bank = contact && 'bankName' in contact ? contact : null;
  return (
    <FormSheet
      open={!!contact}
      form={form}
      title={`编辑${type}`}
      submitText="保存"
      loading={tenant.isPending || landlord.isPending}
      onClose={onClose}
    >
      {contact && (
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            name: contact.name,
            phone: contact.phone,
            idNumber: contact.idNumber ?? '',
            note: contact.note ?? '',
            bankName: bank?.bankName ?? '',
            bankAccount: bank?.bankAccount ?? '',
          }}
          onFinish={(values: ContactDraft) => {
            const data = {
              name: values.name.trim(),
              phone: values.phone,
              idNumber: values.idNumber.trim() || undefined,
              note: values.note.trim() || undefined,
            };
            if (type === '租客') tenant.mutate({ id: contact.id, data });
            else
              landlord.mutate({
                id: contact.id,
                data: {
                  ...data,
                  bankName: values.bankName.trim() || undefined,
                  bankAccount: values.bankAccount.trim() || undefined,
                },
              });
          }}
        >
          <Form.Item name="name" label="姓名" rules={[required('请输入姓名')]}>
            <Input />
          </Form.Item>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[required('请输入手机号'), phoneRule]}
          >
            <Input type="tel" maxLength={11} />
          </Form.Item>
          <Form.Item name="idNumber" label="证件号码">
            <Input />
          </Form.Item>
          {type === '房东' && (
            <>
              <Form.Item name="bankName" label="开户银行">
                <Input />
              </Form.Item>
              <Form.Item name="bankAccount" label="银行账号">
                <Input type="tel" />
              </Form.Item>
            </>
          )}
          <Form.Item name="note" label="备注">
            <TextArea rows={2} />
          </Form.Item>
        </Form>
      )}
    </FormSheet>
  );
}
