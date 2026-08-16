import { useMemo, useState } from 'react';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  useOrganizationsControllerAddMember,
  useOrganizationsControllerCreateRole,
  useOrganizationsControllerDeleteRole,
  useOrganizationsControllerListMembers,
  useOrganizationsControllerListRoles,
  useOrganizationsControllerRemoveMember,
  useOrganizationsControllerUpdateMember,
  useOrganizationsControllerUpdateRole,
  type OrganizationMemberDto,
  type Role,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import {
  ORG_MEMBER_STATUS,
  PERMISSION,
  enumLabel,
  enumOptions,
  enumTag,
} from '../../constants/enums';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface MemberFormValues {
  phone: string;
  roleId: string;
}

interface RoleFormValues {
  name: string;
  description?: string;
  permissions: string[];
}

export default function OrganizationPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();
  const { org } = useAuth();
  const orgId = org?.id ?? '';

  const membersQuery = useOrganizationsControllerListMembers(orgId);
  const rolesQuery = useOrganizationsControllerListRoles(orgId);
  const members = useMemo(
    () => membersQuery.data?.data ?? [],
    [membersQuery.data],
  );
  const roles = useMemo(() => rolesQuery.data?.data ?? [], [rolesQuery.data]);

  const roleOptions = useMemo(
    () => roles.map((role) => ({ label: role.name, value: role.id })),
    [roles],
  );

  const [memberOpen, setMemberOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState<Role | null>(null);
  const [roleOpen, setRoleOpen] = useState(false);
  const [memberForm] = Form.useForm<MemberFormValues>();
  const [roleForm] = Form.useForm<RoleFormValues>();

  const invalidate = () => {
    void membersQuery.refetch();
    void rolesQuery.refetch();
  };

  const addMemberMutation = useOrganizationsControllerAddMember({
    mutation: {
      onSuccess: () => {
        message.success('成员已添加');
        setMemberOpen(false);
        memberForm.resetFields();
        invalidate();
      },
      onError: showError,
    },
  });

  const updateMemberMutation = useOrganizationsControllerUpdateMember({
    mutation: {
      onSuccess: () => {
        message.success('成员角色已更新');
        invalidate();
      },
      onError: showError,
    },
  });

  const removeMemberMutation = useOrganizationsControllerRemoveMember({
    mutation: {
      onSuccess: () => {
        message.success('成员已移除');
        invalidate();
      },
      onError: showError,
    },
  });

  const saveRoleMutation = useOrganizationsControllerCreateRole({
    mutation: {
      onSuccess: () => {
        message.success('角色已创建');
        setRoleOpen(false);
        invalidate();
      },
      onError: showError,
    },
  });

  const updateRoleMutation = useOrganizationsControllerUpdateRole({
    mutation: {
      onSuccess: () => {
        message.success('角色已更新');
        setRoleTarget(null);
        invalidate();
      },
      onError: showError,
    },
  });

  const deleteRoleMutation = useOrganizationsControllerDeleteRole({
    mutation: {
      onSuccess: () => {
        message.success('角色已删除');
        invalidate();
      },
      onError: showError,
    },
  });

  const handleAddMember = async () => {
    const values = await memberForm.validateFields();
    addMemberMutation.mutate({ id: orgId, data: values });
  };

  const handleSaveRole = async () => {
    const values = await roleForm.validateFields();
    saveRoleMutation.mutate({ id: orgId, data: values });
  };

  const handleUpdateRole = async () => {
    if (!roleTarget) return;
    const values = await roleForm.validateFields();
    updateRoleMutation.mutate({
      id: orgId,
      roleId: roleTarget.id,
      data: values,
    });
  };

  const memberColumns: ColumnsType<OrganizationMemberDto> = [
    {
      title: '用户名',
      key: 'username',
      render: (_, record) => record.user?.username ?? '-',
    },
    {
      title: '手机号',
      key: 'phone',
      render: (_, record) => record.user?.phone ?? '-',
    },
    {
      title: '角色',
      key: 'role',
      render: (_, record) =>
        record.role ? (
          <Tag color="blue">{record.role.name}</Tag>
        ) : (
          <Typography.Text type="secondary">未分配</Typography.Text>
        ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string) => enumTag(ORG_MEMBER_STATUS, value),
    },
    {
      title: '加入时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Space size="small">
          <Select
            size="small"
            placeholder="变更角色"
            style={{ width: 140 }}
            options={roleOptions}
            value={record.role?.id ?? undefined}
            onChange={(roleId) =>
              updateMemberMutation.mutate({
                id: orgId,
                memberId: record.id,
                data: { roleId },
              })
            }
          />
          <Popconfirm
            title="确认移除该成员？"
            onConfirm={() =>
              removeMemberMutation.mutate({ id: orgId, memberId: record.id })
            }
          >
            <Button type="link" size="small" danger>
              移除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const roleColumns: ColumnsType<Role> = [
    { title: '名称', dataIndex: 'name', key: 'name' },
    { title: '编码', dataIndex: 'code', key: 'code' },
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
      title: '类型',
      key: 'system',
      render: (_, record) =>
        record.system ? <Tag>系统预置</Tag> : <Tag color="cyan">自定义</Tag>,
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) =>
        record.system ? (
          '-'
        ) : (
          <Space size="small">
            <Button
              type="link"
              size="small"
              onClick={() => {
                setRoleTarget(record);
                roleForm.setFieldsValue({
                  name: record.name,
                  description: record.description ?? undefined,
                  permissions: record.permissions,
                });
              }}
            >
              编辑
            </Button>
            <Popconfirm
              title="确认删除该角色？"
              description="角色下仍有活跃成员时不可删除。"
              onConfirm={() =>
                deleteRoleMutation.mutate({ id: orgId, roleId: record.id })
              }
            >
              <Button type="link" size="small" danger>
                删除
              </Button>
            </Popconfirm>
          </Space>
        ),
    },
  ];

  const permissionOptions = enumOptions(PERMISSION);

  const roleFormItems = (
    <>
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
      >
        <Select
          mode="multiple"
          placeholder="选择该角色拥有的权限"
          options={permissionOptions}
        />
      </Form.Item>
    </>
  );

  return (
    <Card title={`组织管理${org?.name ? `：${org.name}` : ''}`}>
      <Tabs
        items={[
          {
            key: 'members',
            label: '成员',
            children: (
              <>
                <Space style={{ marginBottom: 16 }}>
                  <Button type="primary" onClick={() => setMemberOpen(true)}>
                    添加成员
                  </Button>
                </Space>
                <Table<OrganizationMemberDto>
                  rowKey="id"
                  loading={membersQuery.isLoading}
                  columns={memberColumns}
                  dataSource={members}
                  pagination={{ pageSize: 20 }}
                />
              </>
            ),
          },
          {
            key: 'roles',
            label: '角色',
            children: (
              <>
                <Space style={{ marginBottom: 16 }}>
                  <Button
                    type="primary"
                    onClick={() => {
                      roleForm.resetFields();
                      setRoleOpen(true);
                    }}
                  >
                    新建角色
                  </Button>
                </Space>
                <Table<Role>
                  rowKey="id"
                  loading={rolesQuery.isLoading}
                  columns={roleColumns}
                  dataSource={roles}
                  pagination={{ pageSize: 20 }}
                />
              </>
            ),
          },
        ]}
      />

      {/* 添加成员 */}
      <Modal
        title="添加成员"
        open={memberOpen}
        onOk={() => {
          void handleAddMember();
        }}
        onCancel={() => setMemberOpen(false)}
        confirmLoading={addMemberMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          按手机号添加已注册用户为当前组织成员。
        </Typography.Paragraph>
        <Form form={memberForm} layout="vertical">
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ required: true, message: '请输入手机号' }]}
          >
            <Input maxLength={11} />
          </Form.Item>
          <Form.Item
            name="roleId"
            label="角色"
            rules={[{ required: true, message: '请选择角色' }]}
          >
            <Select options={roleOptions} placeholder="选择角色" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 新建角色 */}
      <Modal
        title="新建角色"
        open={roleOpen}
        onOk={() => {
          void handleSaveRole();
        }}
        onCancel={() => setRoleOpen(false)}
        confirmLoading={saveRoleMutation.isPending}
        destroyOnHidden
      >
        <Form form={roleForm} layout="vertical">
          {roleFormItems}
        </Form>
      </Modal>

      {/* 编辑角色 */}
      <Modal
        title={`编辑角色：${roleTarget?.name ?? ''}`}
        open={roleTarget !== null}
        onOk={() => {
          void handleUpdateRole();
        }}
        onCancel={() => setRoleTarget(null)}
        confirmLoading={updateRoleMutation.isPending}
        destroyOnHidden={false}
      >
        <Form form={roleForm} layout="vertical">
          {roleFormItems}
        </Form>
      </Modal>
    </Card>
  );
}
