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
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  getRolesControllerListRolesQueryKey,
  getUsersControllerListUsersQueryKey,
  useRolesControllerCreateRole,
  useRolesControllerDeleteRole,
  useRolesControllerListRoles,
  includePermissionRequirements,
  useRolesControllerPermissionCatalog,
  useRolesControllerUpdateRole,
  useUsersControllerAddMember,
  useUsersControllerListUsers,
  useUsersControllerRemoveMember,
  useUsersControllerUpdateMember,
} from '@rental-hub/api-client';
import type {
  AddMemberDto,
  CreateRoleDto,
  Role,
  User,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { PageCard, PageHeader, ResizableTable } from '../../components';
import type { ResizableColumnType } from '../../components';
import { PERMISSION, enumLabel } from '../../constants/enums';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
import { usePagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import TransferOwnershipButton from './TransferOwnershipButton';
import { RolePermissionReview } from './RolePermissionReview';
import WorkOrderWorkflowSettings from './WorkOrderWorkflowSettings';

/** 维护组织成员与角色，按当前账号权限加载可操作的数据。 */
export default function OrganizationPage() {
  const { message } = App.useApp();
  const { user: currentUser } = useAuth();
  const showError = useErrorMessage();
  const queryClient = useQueryClient();

  const [memberForm] = Form.useForm<
    Omit<AddMemberDto, 'roleId'> & { roleIds: string[] }
  >();
  const [roleForm] = Form.useForm<CreateRoleDto>();

  const [memberOpen, setMemberOpen] = useState(false);
  const [roleTarget, setRoleTarget] = useState<Role | null>(null);
  const [roleOpen, setRoleOpen] = useState(false);
  const [pendingMemberId, setPendingMemberId] = useState<User['id'] | null>(
    null,
  );

  const tableSticky = useStickyTable();
  const usersPagination = usePagination();
  const rolesPagination = usePagination();

  const owner = currentUser?.role?.code === 'owner';
  const canManageTeam = owner;

  const usersQuery = useUsersControllerListUsers(
    {
      page: usersPagination.page,
      pageSize: usersPagination.pageSize,
    },
    { query: { enabled: canManageTeam } },
  );
  // 角色下拉需要全量选项，与分页表格分开取
  const roleOptionsQuery = useRolesControllerListRoles(
    {
      pageSize: DICTIONARY_PAGE_SIZE,
    },
    { query: { enabled: canManageTeam } },
  );
  const rolesQuery = useRolesControllerListRoles(
    {
      page: rolesPagination.page,
      pageSize: rolesPagination.pageSize,
    },
    { query: { enabled: owner } },
  );

  const users = useMemo(
    () => usersQuery.data?.data?.items ?? [],
    [usersQuery.data],
  );
  const usersTotal = usersQuery.data?.data?.total ?? 0;
  const roles = useMemo(
    () => rolesQuery.data?.data?.items ?? [],
    [rolesQuery.data],
  );
  const rolesTotal = rolesQuery.data?.data?.total ?? 0;
  const roleOptions = useMemo(
    () =>
      (roleOptionsQuery.data?.data?.items ?? [])
        .filter((role) =>
          owner ? role.code !== 'owner' : role.code === 'operator',
        )
        .map((role) => ({
          code: role.code,
          label: role.name,
          value: role.id,
        })),
    [roleOptionsQuery.data, owner],
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: getUsersControllerListUsersQueryKey(),
    });
    void queryClient.invalidateQueries({
      queryKey: getRolesControllerListRolesQueryKey(),
    });
  };

  // ===== Mutations =====
  const addMemberMutation = useUsersControllerAddMember({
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
  const updateMemberMutation = useUsersControllerUpdateMember({
    mutation: {
      onSuccess: () => {
        message.success('成员信息已更新');
        invalidate();
      },
      onError: showError,
      onSettled: () => {
        setPendingMemberId(null);
      },
    },
  });
  const removeMemberMutation = useUsersControllerRemoveMember({
    mutation: {
      onSuccess: () => {
        message.success('成员已移除');
        invalidate();
      },
      onError: showError,
    },
  });
  const saveRoleMutation = useRolesControllerCreateRole({
    mutation: {
      onSuccess: () => {
        message.success('角色已创建');
        setRoleOpen(false);
        invalidate();
      },
      onError: showError,
    },
  });
  const updateRoleMutation = useRolesControllerUpdateRole({
    mutation: {
      onSuccess: () => {
        message.success('角色已更新');
        setRoleTarget(null);
        invalidate();
      },
      onError: showError,
    },
  });
  const deleteRoleMutation = useRolesControllerDeleteRole({
    mutation: {
      onSuccess: () => {
        message.success('角色已删除');
        invalidate();
      },
      onError: showError,
    },
  });

  // ===== Table Columns =====
  const memberColumns: ResizableColumnType<User>[] = [
    { title: '登录账号', dataIndex: 'account', key: 'account', width: 140 },
    {
      title: '姓名',
      dataIndex: 'username',
      key: 'username',
      width: 120,
      minWidth: 100,
    },
    {
      title: '角色',
      key: 'role',
      width: 100,
      minWidth: 90,
      render: (_, record) =>
        record.role ? (
          <Tag color="blue">
            {[record.role, ...(record.additionalRoles ?? [])]
              .map((role) => role.name)
              .join('、')}
          </Tag>
        ) : (
          <Typography.Text type="secondary">未分配</Typography.Text>
        ),
    },
    {
      title: '加入时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 160,
      minWidth: 140,
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      width: 230,
      minWidth: 200,
      fixed: 'right',
      render: (_, record) =>
        currentUser?.id === record.id ? (
          <Typography.Text type="secondary">当前用户</Typography.Text>
        ) : record.role?.code === 'owner' ||
          (!owner && record.role?.code !== 'operator') ? null : (
          <Space size="small">
            {owner &&
              [record.role, ...(record.additionalRoles ?? [])].some(
                (role) => role?.code === 'administrator',
              ) &&
              !record.disabledAt && <TransferOwnershipButton member={record} />}
            <Button
              type="link"
              onClick={() =>
                updateMemberMutation.mutate({
                  id: record.id,
                  data: { disabled: !record.disabledAt },
                })
              }
            >
              {record.disabledAt ? '启用' : '停用'}
            </Button>
            <Select
              placeholder="请选择角色"
              style={{ width: 140 }}
              options={roleOptions}
              mode="multiple"
              value={[
                ...(record.role ? [record.role.id] : []),
                ...(record.additionalRoles ?? []).map((role) => role.id),
              ]}
              disabled={pendingMemberId === record.id}
              onChange={(ids: string[]) => {
                if (!ids.length) return;
                const partnerId = roleOptions.find(
                  (role) => role.code === 'partner',
                )?.value;
                const selected =
                  partnerId && ids.includes(partnerId)
                    ? record.role?.code === 'partner'
                      ? ids.filter((id) => id !== partnerId)
                      : [partnerId]
                    : ids;
                const [roleId, ...additionalRoleIds] = selected;
                if (pendingMemberId === record.id) return;
                setPendingMemberId(record.id);
                updateMemberMutation.mutate({
                  id: record.id,
                  data: { roleId, additionalRoleIds },
                });
              }}
            />
            {owner && (
              <Popconfirm
                title="确认移除该成员？"
                onConfirm={() => removeMemberMutation.mutate({ id: record.id })}
              >
                <Button type="link" size="small" danger>
                  移除
                </Button>
              </Popconfirm>
            )}
          </Space>
        ),
    },
  ];

  const handleAddMember = async () => {
    const { roleIds, ...fields } = await memberForm.validateFields();
    const [roleId, ...additionalRoleIds] = roleIds;
    const values = { ...fields, roleId, additionalRoleIds };
    addMemberMutation.mutate({ data: values });
  };
  const handleSaveRole = async () => {
    const values = await roleForm.validateFields();
    saveRoleMutation.mutate({ data: values });
  };
  const handleUpdateRole = async () => {
    if (!roleTarget) return;
    const values = await roleForm.validateFields();
    updateRoleMutation.mutate({ id: roleTarget.id, data: values });
  };

  const { data: catalog } = useRolesControllerPermissionCatalog({
    query: {
      enabled: !!currentUser?.role?.permissions.some(
        (permission) => permission === '*' || permission === 'role:manage',
      ),
    },
  });

  const roleColumns: ResizableColumnType<Role>[] = [
    {
      title: '名称',
      dataIndex: 'name',
      key: 'name',
      width: 140,
      minWidth: 120,
    },
    {
      title: '编码',
      dataIndex: 'code',
      key: 'code',
      width: 140,
      minWidth: 120,
      ellipsis: true,
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      width: 200,
      minWidth: 140,
      ellipsis: true,
      render: (value: string | null) => value || '-',
    },
    {
      title: '权限',
      key: 'permissions',
      width: 240,
      minWidth: 160,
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
      width: 100,
      minWidth: 90,
      render: (_, record) =>
        record.system ? <Tag>系统预置</Tag> : <Tag color="cyan">自定义</Tag>,
    },
    {
      title: '操作',
      key: 'actions',
      width: 140,
      minWidth: 120,
      fixed: 'right',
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
              onConfirm={() => deleteRoleMutation.mutate({ id: record.id })}
            >
              <Button type="link" size="small" danger>
                删除
              </Button>
            </Popconfirm>
          </Space>
        ),
    },
  ];
  const permissionOptions = (catalog?.data ?? []).map((value) => ({
    value,
    label: enumLabel(PERMISSION, value),
  }));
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
        normalize={includePermissionRequirements}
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

  const openRoleForm = () => {
    roleForm.resetFields();
    setRoleOpen(true);
  };

  return (
    <div>
      <RolePermissionReview
        enabled={
          !!currentUser?.role?.permissions.some(
            (permission) => permission === '*' || permission === 'role:manage',
          )
        }
      />
      <PageHeader
        title="团队与业务设置"
        sub="管理团队成员、分配角色与权限；系统预置角色不可删除。"
      />
      {!canManageTeam && (
        <Typography.Text>当前账号没有团队管理权限。</Typography.Text>
      )}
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
                  <ResizableTable<User>
                    rowKey="id"
                    loading={usersQuery.isLoading}
                    columns={memberColumns}
                    dataSource={users}
                    sticky={tableSticky}
                    scroll={{ x: 'max-content' }}
                    pagination={{
                      ...usersPagination.pagination,
                      total: usersTotal,
                    }}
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
                    <Button type="primary" onClick={openRoleForm}>
                      新建角色
                    </Button>
                  </Space>
                  <ResizableTable<Role>
                    rowKey="id"
                    loading={rolesQuery.isLoading}
                    columns={roleColumns}
                    dataSource={roles}
                    sticky={tableSticky}
                    scroll={{ x: 'max-content' }}
                    pagination={{
                      ...rolesPagination.pagination,
                      total: rolesTotal,
                    }}
                  />
                </>
              ),
            },
            {
              key: 'business-settings',
              label: '业务设置',
              children: <WorkOrderWorkflowSettings />,
            },
          ].filter((item) =>
            item.key === 'roles'
              ? owner
              : item.key === 'business-settings'
                ? owner ||
                  currentUser?.role?.permissions.includes('settings:manage')
                : canManageTeam,
          )}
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
            name="account"
            label="登录账号"
            rules={[
              {
                required: true,
                pattern: /^\S+$/,
                message: '请输入不含空格的账号',
              },
            ]}
          >
            <Input
              maxLength={100}
              autoComplete="username"
              placeholder="自定义登录账号"
            />
          </Form.Item>
          <Form.Item
            name="username"
            label="姓名"
            rules={[{ required: true, message: '请输入姓名' }]}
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
            name="roleIds"
            label="角色"
            rules={[{ required: true, message: '请选择角色' }]}
          >
            <Select
              mode="multiple"
              options={roleOptions}
              placeholder="选择角色"
            />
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
