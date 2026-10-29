import { Button, Form, Input, Toast } from 'antd-mobile';
import { useState } from 'react';
import {
  useFeeTypesControllerCreate,
  useFeeTypesControllerList,
  useFeeTypesControllerRemove,
  useFeeTypesControllerUpdate,
  type FeeType,
} from '@rental-hub/api-client';
import { Can, PERMISSIONS, usePermission } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import FormSheet from '../../components/FormSheet';
import { ListState } from '../../components/UI';
import { errorMessage } from '../../lib/format';

/** 维护签约附加费字典，删除不影响租约已保存的名称快照。 */
export default function FeeTypeSettings() {
  const [form] = Form.useForm<{ name: string }>();
  const [editing, setEditing] = useState<FeeType | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<FeeType | null>(null);
  const can = usePermission();
  const query = useFeeTypesControllerList({
    query: { enabled: can(PERMISSIONS.leaseView) },
  });
  const create = useFeeTypesControllerCreate({
    mutation: {
      onSuccess() {
        Toast.show('附加费类型已新增');
        setCreating(false);
        void query.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const update = useFeeTypesControllerUpdate({
    mutation: {
      onSuccess() {
        Toast.show('附加费类型已重命名');
        setEditing(null);
        void query.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const remove = useFeeTypesControllerRemove({
    mutation: {
      onSuccess() {
        Toast.show('附加费类型已删除');
        setDeleting(null);
        void query.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const fees = query.data?.data ?? [];
  const target = editing ?? (creating ? ({} as FeeType) : null);
  return (
    <section>
      <Can permission={PERMISSIONS.leaseManage}>
        <Button block color="primary" onClick={() => setCreating(true)}>
          新增附加费类型
        </Button>
      </Can>
      <ListState
        loading={query.isLoading}
        error={query.error}
        empty={!fees.length}
        onRetry={() => void query.refetch()}
      />
      {fees.map((fee) => (
        <div className="ledger-row" key={fee.id}>
          <span>{fee.name}</span>
          <Can permission={PERMISSIONS.leaseManage}>
            <Button size="mini" onClick={() => setEditing(fee)}>
              重命名
            </Button>
            <Button
              size="mini"
              color="danger"
              fill="none"
              onClick={() => setDeleting(fee)}
            >
              删除
            </Button>
          </Can>
        </div>
      ))}
      <FormSheet
        open={!!target}
        form={form}
        title={editing ? '重命名附加费' : '新增附加费'}
        submitText="保存"
        loading={create.isPending || update.isPending}
        onClose={() => {
          setEditing(null);
          setCreating(false);
        }}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ name: editing?.name ?? '' }}
          onFinish={(values: { name: string }) => {
            if (editing)
              update.mutate({
                id: editing.id,
                data: { name: values.name.trim() },
              });
            else create.mutate({ data: { name: values.name.trim() } });
          }}
        >
          <Form.Item
            name="name"
            label="类型名称"
            rules={[{ required: true, whitespace: true, max: 20 }]}
          >
            <Input maxLength={20} />
          </Form.Item>
        </Form>
      </FormSheet>
      <ConfirmSheet
        open={!!deleting}
        title="删除附加费类型"
        description="已签约租约保留原名称，不受字典删除影响。"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate({ id: deleting.id })}
      />
    </section>
  );
}
