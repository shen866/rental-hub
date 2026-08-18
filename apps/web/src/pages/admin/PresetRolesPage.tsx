import { useState } from 'react';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  useAdminPresetRolesControllerListPresetRoles,
  useAdminPresetRolesControllerUpdatePresetRole,
  type Role,
  type UpdatePresetRoleDto,
} from '@rental-hub/api-client';
import { PERMISSION, enumLabel, enumOptions } from '../../constants/enums';
import { useErrorMessage } from '../../lib/http';

/** 权限选项：组织内权限串 + 全部权限通配符 */
const PERMISSION_OPTIONS = [
  { label: '全部权限', value: '*' },
  ...enumOptions(PERMISSION),
];

/** 预设角色管理：系统预置组织角色的名称/描述/权限维护 */
export default function PresetRolesPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const [target, setTarget] = useState<Role | null>(null);
  const [form] = Form.useForm<UpdatePresetRoleDto>();

  const rolesQuery = useAdminPresetRolesControllerListPresetRoles();
  const roles = rolesQuery.data?.data ?? [];

  const updateRole = useAdminPresetRolesControllerUpdatePresetRole({
    mutation: {
      onSuccess: () => {
        message.success('预设角色已更新');
        setTarget(null);
        void rolesQuery.refetch();
      },
      onError: showError,
    },
  });

  const openEdit = (record: Role) => {
    form.setFieldsValue({
      name: record.name,
      description: record.description ?? undefined,
      permissions: record.permissions,
    });
    setTarget(record);
  };

  const columns: ColumnsType<Role> = [
    { title: '编码', dataIndex: 'code', key: 'code' },
    { title: '名称', dataIndex: 'name', key: 'name' },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      render: (value: string | null) => value || '-',
    },
    {
      title: '权限',
      key: 'permissions',
      render: (_, record) =>
        record.permissions.includes('*') ? (
          <Tag color="gold">全部权限</Tag>
        ) : (
          <Space size={4} wrap>
            {record.permissions.map((permission) => (
              <Tag key={permission}>{enumLabel(PERMISSION, permission)}</Tag>
            ))}
          </Space>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Button type="link" size="small" onClick={() => openEdit(record)}>
          编辑
        </Button>
      ),
    },
  ];

  return (
    <Card title="预设角色">
      <Table<Role>
        rowKey="id"
        loading={rolesQuery.isLoading}
        columns={columns}
        dataSource={roles}
        pagination={false}
      />

      <Modal
        title={`编辑预设角色：${target?.name ?? ''}`}
        open={target !== null}
        onCancel={() => setTarget(null)}
        onOk={() => form.submit()}
        confirmLoading={updateRole.isPending}
        destroyOnHidden={false}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values) => {
            if (target) {
              updateRole.mutate({ id: target.id, data: values });
            }
          }}
        >
          <Form.Item
            name="name"
            label="角色名称"
            rules={[{ required: true, message: '请输入角色名称' }]}
          >
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="description" label="描述（可选）">
            <Input.TextArea rows={2} maxLength={200} />
          </Form.Item>
          <Form.Item
            name="permissions"
            label="权限"
            rules={[{ required: true, message: '请选择至少一项权限' }]}
            extra="owner 角色必须保留「全部权限」"
          >
            <Select
              mode="multiple"
              placeholder="选择该角色拥有的权限"
              options={PERMISSION_OPTIONS}
            />
          </Form.Item>
        </Form>
      </Modal>
    </Card>
  );
}
