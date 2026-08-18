import { App, Card, Select, Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  SetSystemRoleDtoSystemRole,
  useAdminUsersControllerListUsers,
  useAdminUsersControllerSetSystemRole,
} from '@rental-hub/api-client';
import { SYSTEM_ROLE, enumTag } from '../../constants/enums';
import { formatDateTime } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';

/** 平台用户列表项（生成类型 data 为 void，这里与 admin-users.service.ts 对齐） */
interface AdminUserItem {
  id: string;
  phone: string;
  username: string;
  systemRole: string;
  createdAt: string;
}

const ROLE_OPTIONS = [
  { label: '系统管理员', value: SetSystemRoleDtoSystemRole.ADMIN },
  { label: '运营人员', value: SetSystemRoleDtoSystemRole.OPERATOR },
  { label: '普通用户', value: SetSystemRoleDtoSystemRole.USER },
];

/** 平台用户管理：全量用户列表 + 系统角色分配 */
export default function UsersPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const usersQuery = useAdminUsersControllerListUsers();
  const users = (usersQuery.data?.data ?? []) as unknown as AdminUserItem[];

  const setSystemRole = useAdminUsersControllerSetSystemRole({
    mutation: {
      onSuccess: () => {
        message.success('系统角色已更新');
        void usersQuery.refetch();
      },
      onError: (error) => {
        showError(error);
        void usersQuery.refetch();
      },
    },
  });

  const columns: ColumnsType<AdminUserItem> = [
    { title: '手机号', dataIndex: 'phone', key: 'phone' },
    { title: '用户名', dataIndex: 'username', key: 'username' },
    {
      title: '系统角色',
      dataIndex: 'systemRole',
      key: 'systemRole',
      render: (value: string) => enumTag(SYSTEM_ROLE, value),
    },
    {
      title: '注册时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (value: string) => formatDateTime(value),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_, record) => (
        <Select
          size="small"
          style={{ width: 140 }}
          options={ROLE_OPTIONS}
          value={record.systemRole}
          onChange={(value) =>
            setSystemRole.mutate({
              id: record.id,
              data: { systemRole: value as SetSystemRoleDtoSystemRole },
            })
          }
        />
      ),
    },
  ];

  return (
    <Card title="用户管理">
      <Table<AdminUserItem>
        rowKey="id"
        loading={usersQuery.isLoading}
        columns={columns}
        dataSource={users}
        pagination={{ pageSize: 20 }}
      />
    </Card>
  );
}
