import { Button, Form, Input, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerRemove,
  useApartmentsControllerUpdate,
  type Apartment,
} from '@rental-hub/api-client';
import ConfirmSheet from '../../components/ConfirmSheet';
import FormSheet from '../../components/FormSheet';
import NumberInput from '../../components/NumberInput';
import { Can, PERMISSIONS } from '../../auth/permissions';
import { errorMessage } from '../../lib/format';

type ApartmentDraft = { name: string; address: string; floors?: number | null };

/** 维护公寓基础档案，并让删除后的导航与缓存状态保持一致。 */
export default function ApartmentMaintenance({
  apartment,
}: {
  apartment: Apartment;
}) {
  const navigate = useNavigate();
  const [form] = Form.useForm<ApartmentDraft>();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const update = useApartmentsControllerUpdate({
    mutation: {
      onSuccess() {
        Toast.show('公寓资料已保存');
        setEditing(false);
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const remove = useApartmentsControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('公寓已删除');
        void navigate('/apartments');
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <Can permission={PERMISSIONS.apartmentManage}>
      <div className="room-list-actions">
        <Button size="small" onClick={() => setEditing(true)}>
          编辑公寓
        </Button>
        <Button
          size="small"
          color="danger"
          fill="none"
          onClick={() => setDeleting(true)}
        >
          删除
        </Button>
      </div>
      <FormSheet
        open={editing}
        form={form}
        title="编辑公寓"
        submitText="保存"
        loading={update.isPending}
        onClose={() => setEditing(false)}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            name: apartment.name,
            address: apartment.address,
            floors: apartment.floors,
          }}
          onFinish={(values: ApartmentDraft) =>
            update.mutate({
              id: apartment.id,
              data: {
                name: values.name.trim(),
                address: values.address.trim(),
                floors: values.floors ?? undefined,
              },
            })
          }
        >
          <Form.Item
            name="name"
            label="名称"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="address"
            label="地址"
            rules={[{ required: true, whitespace: true }]}
          >
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item name="floors" label="楼层数">
            <NumberInput min={1} digits={0} />
          </Form.Item>
        </Form>
      </FormSheet>
      <ConfirmSheet
        open={deleting}
        title="删除公寓"
        description="仅无关联业务数据的公寓可删除；后端会阻止有损删除。"
        loading={remove.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate({ id: apartment.id })}
      />
    </Can>
  );
}
