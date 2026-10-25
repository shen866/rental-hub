import { Form, Input, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useTenantsControllerCreate,
  type Tenant,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { useRentalData } from '../../data/RentalDataContext';
import { errorMessage } from '../../lib/format';

const initialTenant = { name: '', phone: '', idNumber: '', note: '' };

/** 在租约表单内独立创建租客，并回传新档案供直接选择。 */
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
  const [draft, setDraft] = useState(initialTenant);
  const create = useTenantsControllerCreate({
    mutation: {
      async onSuccess(response) {
        await refresh();
        if (!response.data) {
          Toast.show('租客接口未返回新档案');
          return;
        }
        Toast.show('租客已创建');
        setDraft(initialTenant);
        onCreated(response.data);
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });

  const update = (key: keyof typeof draft) => (value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  /** 校验并提交独立租客档案，成功后由父表单选中新租客。 */
  const handleSubmit = () => {
    if (!draft.name.trim() || !/^1\d{10}$/.test(draft.phone)) {
      Toast.show('请填写租客姓名和正确的 11 位手机号');
      return;
    }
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
      title="新建租客"
      subtitle="无需离开租约表单"
      submitText="保存并选择租客"
      loading={create.isPending}
      onClose={onClose}
      onSubmit={handleSubmit}
    >
      <Form layout="vertical">
        <Form.Item label="租客姓名" required>
          <Input
            value={draft.name}
            onChange={update('name')}
            placeholder="请输入姓名"
          />
        </Form.Item>
        <Form.Item label="手机号" required>
          <Input
            type="tel"
            maxLength={11}
            value={draft.phone}
            onChange={update('phone')}
            placeholder="11 位手机号"
          />
        </Form.Item>
        <Form.Item label="身份证号">
          <Input
            value={draft.idNumber}
            onChange={update('idNumber')}
            placeholder="选填"
          />
        </Form.Item>
        <Form.Item label="备注">
          <Input
            value={draft.note}
            onChange={update('note')}
            placeholder="选填"
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
