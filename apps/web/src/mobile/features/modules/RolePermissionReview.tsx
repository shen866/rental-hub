import {
  Button,
  Form,
  NoticeBar,
  Selector,
  TextArea,
  Toast,
} from 'antd-mobile';
import { useState } from 'react';
import {
  useRolesControllerInvalidPermissions,
  useRolesControllerPermissionCatalog,
  useRolesControllerRepairPermissions,
  type Role,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

type RepairDraft = { permissions: string[]; reason: string };

/** 明示无效旧权限并由管理员重新选择，不自动推断替代权限。 */
export default function RolePermissionReview({
  enabled,
}: {
  enabled: boolean;
}) {
  const [selected, setSelected] = useState<Role | null>(null);
  const [form] = Form.useForm<RepairDraft>();
  const invalid = useRolesControllerInvalidPermissions({ query: { enabled } });
  const catalog = useRolesControllerPermissionCatalog({ query: { enabled } });
  const repair = useRolesControllerRepairPermissions({
    mutation: {
      onSuccess() {
        Toast.show('权限已修复并保存变更历史');
        setSelected(null);
        void invalid.refetch();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const roles = invalid.data?.data ?? [];
  if (!roles.length) return null;
  return (
    <>
      <NoticeBar
        color="alert"
        content={`发现 ${roles.length} 个角色含无效权限`}
      />
      {roles.map((role) => (
        <div className="ledger-row" key={role.id}>
          <span>
            {role.name}
            <small>{role.permissions.join('、')}</small>
          </span>
          <Button size="mini" onClick={() => setSelected(role)}>
            重新选择权限
          </Button>
        </div>
      ))}
      <FormSheet
        open={!!selected}
        form={form}
        title={`修复 ${selected?.name ?? ''}`}
        submitText="保存修复"
        loading={repair.isPending}
        onClose={() => setSelected(null)}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ permissions: [], reason: '' }}
          onFinish={(values: RepairDraft) =>
            selected && repair.mutate({ id: selected.id, data: values })
          }
        >
          <Form.Item name="permissions" label="保留的有效权限">
            <Selector
              multiple
              options={(catalog.data?.data ?? []).map((permission) => ({
                label: permission,
                value: permission,
              }))}
            />
          </Form.Item>
          <Form.Item
            name="reason"
            label="修复原因"
            rules={[{ required: true, whitespace: true }]}
          >
            <TextArea rows={3} />
          </Form.Item>
        </Form>
      </FormSheet>
    </>
  );
}
