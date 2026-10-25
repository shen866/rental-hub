import { Form, Input, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useApartmentsControllerCreate } from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

export default function ApartmentForm({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState({ name: '', address: '', floors: '1' });
  const create = useApartmentsControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('公寓已创建');
        setDraft({ name: '', address: '', floors: '1' });
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <FormSheet
      open={open}
      title="录入基础资料"
      subtitle="新增公寓"
      submitText="创建公寓"
      loading={create.isPending}
      onClose={onClose}
      onSubmit={() => {
        if (!draft.name || !draft.address)
          return Toast.show('请填写公寓名称和地址');
        create.mutate({
          data: { ...draft, floors: Number(draft.floors) || undefined },
        });
      }}
    >
      <Form layout="vertical">
        <Form.Item label="公寓名称" required>
          <Input
            placeholder="例如：云栖里"
            value={draft.name}
            onChange={(name) => setDraft({ ...draft, name })}
          />
        </Form.Item>
        <Form.Item label="详细地址" required>
          <Input
            value={draft.address}
            onChange={(address) => setDraft({ ...draft, address })}
          />
        </Form.Item>
        <Form.Item label="楼层数量">
          <Input
            type="number"
            value={draft.floors}
            onChange={(floors) => setDraft({ ...draft, floors })}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
