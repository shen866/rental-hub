import { useMemo, useState } from 'react';
import {
  App,
  Button,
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/AuthContext';
import { PageCard, PageHeader } from '../../components';
import { PERMISSION, enumLabel, enumOptions } from '../../constants/enums';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

interface Role {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  permissions: string[];
  system: boolean;
  /** 是否为分工模板（仅用于克隆创建自定义角色） */
  isTemplate?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface MemberUser {
  id: string;
  phone: string;
  username: string;
  roleId?: string | null;
  role?: Role | null;
  createdAt: string;
  updatedAt: string;
}

interface MemberFormValues {
  phone: string;
  username: string;
  password: string;
  roleId: string;
}

interface RoleFormValues {
  name: string;
  description?: string;
  permissions: string[];
}

interface CloneRoleFormValues {
  templateCode: string;
  name: string;
  description?: string;
  permissions: string[];
}

/** 简单封装带 auth 头的 fetch，解包 { data } 响应 */
async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('token');
  const headers = new Headers(options.headers ?? {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  headers.set('Content-Type', 'application/json');
  const response = await fetch(url, { ...options, headers });
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const message =
      (body &&
      typeof body === 'object' &&
      'message' in body &&
      typeof body.message === 'string'
        ? body.message
        : null) ?? '请求失败，请稍后重试';
    throw new Error(message);
  }
  if (body && typeof body === 'object' && 'data' in body) {
    return (body as { data: T }).data;
  }
  return body as T;
}

export default function OrganizationPage() {
  const { message } = App.useApp();
  const { user: currentUser } = useAuth();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  // 用户列表 & 角色列表（通过 REST API 直接调用，无需 organizations 控制器 hooks）
  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: () => apiFetch<MemberUser[]>('/api/v1/staff/users'),
  });
  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => apiFetch<Role[]>('/api/v1/staff/roles'),
  });
  const users = useMemo(() => usersQuery.data ?? [], [usersQuery.data]);
  const roles = useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);

  const roleOptions = useMemo(
    () => roles.map((role) => ({ label: role.name, value: role.id })),
    [roles],
  );

  const [memberOpen, setMemberOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState<Role | null>(null);
  const [roleOpen, setRoleOpen] = useState(false);
  const [cloneOpen, setCloneOpen] = useState(false);
  const [memberForm] = Form.useForm<MemberFormValues>();
  const [roleForm] = Form.useForm<RoleFormValues>();
  const [cloneForm] = Form.useForm<CloneRoleFormValues>();

  /** 分工模板（tpl_ 前缀且 isTemplate），供克隆 */
  const roleTemplates = useMemo(
    () => roles.filter((role) => role.isTemplate),
    [roles],
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] });
    void queryClient.invalidateQueries({ queryKey: ['roles'] });
  };

  // ===== Mutations =====
  const addMemberMutation = useMutation({
    mutationFn: (values: MemberFormValues) =>
      apiFetch<MemberUser>('/api/v1/staff/users/members', {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      message.success('成员已添加');
      setMemberOpen(false);
      memberForm.resetFields();
      invalidate();
    },
    onError: showError,
  });

  const updateMemberMutation = useMutation({
    mutationFn: ({
      id,
      roleId,
      username,
    }: {
      id: string;
      roleId?: string;
      username?: string;
    }) =>
      apiFetch('/api/v1/staff/users/members/' + id, {
        method: 'PATCH',
        body: JSON.stringify({ roleId, username }),
      }),
    onSuccess: () => {
      message.success('成员信息已更新');
      invalidate();
    },
    onError: showError,
  });

  const removeMemberMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch('/api/v1/staff/users/members/' + id, { method: 'DELETE' }),
    onSuccess: () => {
      message.success('成员已移除');
      invalidate();
    },
    onError: showError,
  });

  const saveRoleMutation = useMutation({
    mutationFn: (values: RoleFormValues) =>
      apiFetch<Role>('/api/v1/staff/roles', {
        method: 'POST',
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      message.success('角色已创建');
      setRoleOpen(false);
      invalidate();
    },
    onError: showError,
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ id, values }: { id: string; values: RoleFormValues }) =>
      apiFetch('/api/v1/staff/roles/' + id, {
        method: 'PATCH',
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      message.success('角色已更新');
      setRoleTarget(null);
      invalidate();
    },
    onError: showError,
  });

  const deleteRoleMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch('/api/v1/staff/roles/' + id, { method: 'DELETE' }),
    onSuccess: () => {
      message.success('角色已删除');
      invalidate();
    },
    onError: showError,
  });

  // F-7：从分工模板克隆创建自定义角色
  const cloneRoleMutation = useMutation({
    mutationFn: (values: CloneRoleFormValues) =>
      apiFetch<Role>(
        `/api/v1/staff/roles/templates/${encodeURIComponent(values.templateCode)}/clone`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: values.name,
            description: values.description,
            permissions: values.permissions,
          }),
        },
      ),
    onSuccess: () => {
      message.success('角色已从模板克隆创建');
      setCloneOpen(false);
      cloneForm.resetFields();
      invalidate();
    },
    onError: showError,
  });

  const handleAddMember = async () => {
    const values = await memberForm.validateFields();
    addMemberMutation.mutate(values);
  };

  const handleSaveRole = async () => {
    const values = await roleForm.validateFields();
    saveRoleMutation.mutate(values);
  };

  const handleCloneRole = async () => {
    const values = await cloneForm.validateFields();
    cloneRoleMutation.mutate(values);
  };

  const handleUpdateRole = async () => {
    if (!roleTarget) return;
    const values = await roleForm.validateFields();
    updateRoleMutation.mutate({ id: roleTarget.id, values });
  };

  // ===== Table Columns =====
  const memberColumns: ColumnsType<MemberUser> = [
    {
      title: '用户名',
      dataIndex: 'username',
      key: 'username',
    },
    {
      title: '手机号',
      dataIndex: 'phone',
      key: 'phone',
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
      title: '加入时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) =>
        currentUser?.id === record.id ? (
          <Typography.Text type="secondary">当前用户</Typography.Text>
        ) : (
          <Space size="small">
            <Select
              size="small"
              placeholder="变更角色"
              style={{ width: 140 }}
              options={roleOptions}
              value={record.role?.id ?? undefined}
              onChange={(roleId) =>
                updateMemberMutation.mutate({ id: record.id, roleId })
              }
            />
            <Popconfirm
              title="确认移除该成员？"
              onConfirm={() => removeMemberMutation.mutate(record.id)}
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
        record.isTemplate ? (
          <Tag color="purple">分工模板</Tag>
        ) : record.system ? (
          <Tag>系统预置</Tag>
        ) : (
          <Tag color="cyan">自定义</Tag>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) =>
        record.isTemplate ? (
          <Button
            type="link"
            size="small"
            onClick={() => {
              cloneForm.setFieldsValue({
                templateCode: record.code,
                name: `${record.name}（克隆）`,
                description: `从模板「${record.name}」克隆`,
                permissions: [...record.permissions],
              });
              setCloneOpen(true);
            }}
          >
            克隆
          </Button>
        ) : record.system ? (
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
              onConfirm={() => deleteRoleMutation.mutate(record.id)}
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
    <div>
      <PageHeader
        title="用户与角色管理"
        sub="管理团队成员、分配角色与权限；系统预置角色不可删除，分工模板可克隆为自定义角色。"
      />
      <PageCard>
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
                  <Table<MemberUser>
                    rowKey="id"
                    loading={usersQuery.isLoading}
                    columns={memberColumns}
                    dataSource={users}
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
                    <Button
                      onClick={() => {
                        cloneForm.resetFields();
                        setCloneOpen(true);
                      }}
                      disabled={roleTemplates.length === 0}
                    >
                      从模板克隆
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
      </PageCard>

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
        <Form form={memberForm} layout="vertical" preserve={false}>
          <Form.Item
            name="phone"
            label="手机号"
            rules={[{ required: true, message: '请输入手机号' }]}
          >
            <Input maxLength={11} placeholder="用于登录的手机号" />
          </Form.Item>
          <Form.Item
            name="username"
            label="用户名"
            rules={[{ required: true, message: '请输入用户名' }]}
          >
            <Input maxLength={50} placeholder="成员展示名称" />
          </Form.Item>
          <Form.Item
            name="password"
            label="初始密码"
            rules={[{ required: true, message: '请设置初始密码' }]}
          >
            <Input.Password placeholder="首次登录后建议自行修改" />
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
        <Form form={roleForm} layout="vertical" preserve={false}>
          {roleFormItems}
        </Form>
      </Modal>

      {/* 从模板克隆角色（F-7） */}
      <Modal
        title="从模板克隆角色"
        open={cloneOpen}
        onOk={() => {
          void handleCloneRole();
        }}
        onCancel={() => setCloneOpen(false)}
        confirmLoading={cloneRoleMutation.isPending}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          基于分工模板克隆创建自定义角色，可调整名称与权限组合。
        </Typography.Paragraph>
        <Form form={cloneForm} layout="vertical" preserve={false}>
          <Form.Item
            name="templateCode"
            label="角色模板"
            rules={[{ required: true, message: '请选择角色模板' }]}
          >
            <Select
              placeholder="选择分工模板"
              options={roleTemplates.map((template) => ({
                label: `${template.name}（${template.description ?? ''}）`,
                value: template.code,
              }))}
              onChange={(code) => {
                const template = roleTemplates.find(
                  (item) => item.code === code,
                );
                if (template) {
                  cloneForm.setFieldsValue({
                    name: `${template.name}（克隆）`,
                    description: `从模板「${template.name}」克隆`,
                    permissions: [...template.permissions],
                  });
                }
              }}
            />
          </Form.Item>
          <Form.Item
            name="name"
            label="新角色名称"
            rules={[{ required: true, message: '请输入角色名称' }]}
          >
            <Input maxLength={50} />
          </Form.Item>
          <Form.Item name="description" label="描述（可选）">
            <Input.TextArea rows={2} maxLength={200} />
          </Form.Item>
          <Form.Item
            name="permissions"
            label="权限（默认继承模板，可增删）"
            rules={[{ required: true, message: '请选择至少一项权限' }]}
          >
            <Select
              mode="multiple"
              placeholder="选择该角色拥有的权限"
              options={permissionOptions}
            />
          </Form.Item>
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
        <Form form={roleForm} layout="vertical" preserve={false}>
          {roleFormItems}
        </Form>
      </Modal>
    </div>
  );
}
