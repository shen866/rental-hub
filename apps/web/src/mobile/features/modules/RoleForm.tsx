import { Form, Input, Selector, TextArea, Toast } from 'antd-mobile';
import {
  useRolesControllerCreateRole,
  useRolesControllerPermissionCatalog,
  useRolesControllerUpdateRole,
  type Role,
} from '@rental-hub/api-client';
import FormSheet from '../../components/FormSheet';
import { errorMessage } from '../../lib/format';

type RoleDraft = { name: string; description: string; permissions: string[] };

/** 新建或编辑自定义角色，权限选项来自当前服务端目录。 */
export default function RoleForm({
  role,
  open,
  onClose,
  onSaved,
}: {
  role?: Role | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<RoleDraft>();
  const catalog = useRolesControllerPermissionCatalog();
  const create = useRolesControllerCreateRole({
    mutation: {
      onSuccess() {
        Toast.show('角色已创建');
        onSaved();
        onClose();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const update = useRolesControllerUpdateRole({
    mutation: {
      onSuccess() {
        Toast.show('角色已更新');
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
      form={form}
      title={role ? `编辑角色 ${role.name}` : '新建角色'}
      submitText="保存"
      loading={create.isPending || update.isPending}
      onClose={onClose}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          name: role?.name ?? '',
          description: role?.description ?? '',
          permissions: role?.permissions ?? [],
        }}
        onFinish={(values: RoleDraft) => {
          const data = {
            name: values.name.trim(),
            description: values.description.trim() || undefined,
            permissions: values.permissions,
          };
          if (role) update.mutate({ id: role.id, data });
          else create.mutate({ data });
        }}
      >
        <Form.Item
          name="name"
          label="角色名称"
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={50} />
        </Form.Item>
        <Form.Item name="description" label="描述">
          <TextArea rows={2} maxLength={200} />
        </Form.Item>
        <Form.Item name="permissions" label="权限" rules={[{ required: true }]}>
          <Selector
            multiple
            options={(catalog.data?.data ?? []).map((permission) => ({
              label: permission,
              value: permission,
            }))}
          />
        </Form.Item>
      </Form>
    </FormSheet>
  );
}
