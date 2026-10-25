import { Form, Input, TextArea, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useLandlordsControllerCreate,
  useTenantsControllerCreate,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

const initialDraft = {
  name: '',
  phone: '',
  idNumber: '',
  bankName: '',
  bankAccount: '',
  note: '',
};

const optionalText = (value: string) => value.trim() || undefined;

/** 根据联系人类型创建真实房东或租客档案，成功后清空并刷新。 */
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
  const [draft, setDraft] = useState(initialDraft);
  const createTenant = useTenantsControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('租客已创建');
        setDraft(initialDraft);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const createLandlord = useLandlordsControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('房东已创建');
        setDraft(initialDraft);
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const update = (key: keyof typeof draft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  /** 校验姓名与大陆手机号，并按当前页签提交对应联系人接口。 */
  const handleSubmit = () => {
    if (!draft.name.trim()) return Toast.show('请填写姓名');
    if (!/^1\d{10}$/.test(draft.phone)) {
      return Toast.show('请填写正确的 11 位手机号');
    }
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
      title={`新建${type}档案`}
      subtitle={type === '租客' ? 'TENANT' : 'LANDLORD'}
      submitText={`创建${type}`}
      loading={saving}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <Form layout="vertical">
        <Form.Item label="姓名" required>
          <Input
            value={draft.name}
            onChange={(value) => update('name', value)}
          />
        </Form.Item>
        <Form.Item label="手机号" required>
          <Input
            type="tel"
            maxLength={11}
            value={draft.phone}
            onChange={(value) => update('phone', value)}
          />
        </Form.Item>
        <Form.Item label="证件号码">
          <Input
            value={draft.idNumber}
            onChange={(value) => update('idNumber', value)}
          />
        </Form.Item>
        {type === '房东' && (
          <>
            <Form.Item label="开户银行">
              <Input
                value={draft.bankName}
                onChange={(value) => update('bankName', value)}
              />
            </Form.Item>
            <Form.Item label="银行账号">
              <Input
                value={draft.bankAccount}
                onChange={(value) => update('bankAccount', value)}
              />
            </Form.Item>
          </>
        )}
        <Form.Item label="备注">
          <TextArea
            rows={2}
            value={draft.note}
            onChange={(value) => update('note', value)}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
