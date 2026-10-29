import { Button, Selector, Switch, Tabs, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRolesControllerDeleteRole,
  useRolesControllerListRoles,
  useUsersControllerListUsers,
  useUsersControllerRemoveMember,
  useUsersControllerUpdateMember,
  type Role,
  type User,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { Can, PERMISSIONS, usePermission } from '../../auth/permissions';
import ConfirmSheet from '../../components/ConfirmSheet';
import Pager from '../../components/Pager';
import { ListState } from '../../components/UI';
import { useServerPagination } from '../../hooks/useServerPagination';
import { errorMessage } from '../../lib/format';
import { refreshBusinessQueries } from '../../lib/refresh';
import MemberForm from './MemberForm';
import ModuleLayout from './ModuleLayout';
import RoleForm from './RoleForm';
import RolePermissionReview from './RolePermissionReview';

/** 管理成员、角色与无效权限修复，系统预置角色保持只读。 */
export default function TeamPage() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const can = usePermission();
  const [tab, setTab] = useState(can(PERMISSIONS.userManage) ? '成员' : '角色');
  const [memberOpen, setMemberOpen] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [removing, setRemoving] = useState<User | Role | null>(null);
  const { page, pageSize, setPage } = useServerPagination();
  const users = useUsersControllerListUsers(
    { page, pageSize },
    { query: { enabled: tab === '成员' && can(PERMISSIONS.userManage) } },
  );
  const roles = useRolesControllerListRoles(
    { page, pageSize },
    {
      query: {
        enabled: can(PERMISSIONS.roleManage) || can(PERMISSIONS.userManage),
      },
    },
  );
  const roleOptions = roles.data?.data.items ?? [];
  const members = users.data?.data.items ?? [];
  const refresh = () => {
    void users.refetch();
    void roles.refetch();
    void refreshBusinessQueries(queryClient);
  };
  const update = useUsersControllerUpdateMember({
    mutation: {
      onSuccess() {
        Toast.show('成员已更新');
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const removeMember = useUsersControllerRemoveMember({
    mutation: {
      onSuccess() {
        Toast.show('成员已移除');
        setRemoving(null);
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  const deleteRole = useRolesControllerDeleteRole({
    mutation: {
      onSuccess() {
        Toast.show('角色已删除');
        setRemoving(null);
        refresh();
      },
      onError(error) {
        Toast.show(errorMessage(error));
      },
    },
  });
  return (
    <ModuleLayout title="团队与权限" eyebrow="TEAM & ROLES">
      <Can permission={PERMISSIONS.roleManage}>
        <RolePermissionReview enabled />
      </Can>
      <Tabs className="soft-tabs" activeKey={tab} onChange={setTab}>
        <Tabs.Tab title="成员" key="成员" />
        <Tabs.Tab title="角色" key="角色" />
      </Tabs>
      {tab === '成员' ? (
        <>
          <Can permission={PERMISSIONS.userManage}>
            <Button block color="primary" onClick={() => setMemberOpen(true)}>
              添加成员
            </Button>
          </Can>
          <ListState
            loading={users.isLoading}
            error={users.error}
            empty={!members.length}
            onRetry={() => void users.refetch()}
          />
          {members.map((member) => (
            <div className="contact-row" key={member.id}>
              <div className="avatar tiny">{member.username.slice(0, 1)}</div>
              <div>
                <strong>{member.username}</strong>
                <span>{member.phone}</span>
                <small>
                  {member.disabledAt ? '已停用' : '正常'} ·{' '}
                  {member.role?.name ?? '未分配角色'}
                </small>
              </div>
              {currentUser?.id !== member.id && (
                <Can permission={PERMISSIONS.userManage}>
                  <Selector
                    options={roleOptions.map((role) => ({
                      label: role.name,
                      value: role.id,
                    }))}
                    value={member.role?.id ? [member.role.id] : []}
                    onChange={(value) =>
                      update.mutate({
                        id: member.id,
                        data: { roleId: value[0] },
                      })
                    }
                  />
                  <Switch
                    checked={!member.disabledAt}
                    onChange={(checked) =>
                      update.mutate({
                        id: member.id,
                        data: { disabled: !checked },
                      })
                    }
                  />
                  <Button
                    size="mini"
                    color="danger"
                    fill="none"
                    onClick={() => setRemoving(member)}
                  >
                    移除
                  </Button>
                </Can>
              )}
            </div>
          ))}
          <Pager
            page={page}
            pageSize={pageSize}
            total={users.data?.data.total ?? 0}
            onChange={setPage}
          />
        </>
      ) : (
        <>
          <Can permission={PERMISSIONS.roleManage}>
            <Button block color="primary" onClick={() => setRoleOpen(true)}>
              新建角色
            </Button>
          </Can>
          <ListState
            loading={roles.isLoading}
            error={roles.error}
            empty={!roleOptions.length}
            onRetry={() => void roles.refetch()}
          />
          {roleOptions.map((role) => (
            <div className="contact-row" key={role.id}>
              <div>
                <strong>{role.name}</strong>
                <span>
                  {role.permissions.includes('*')
                    ? '全部权限'
                    : role.permissions.join('、')}
                </span>
                <small>
                  {role.system ? '系统预置' : role.description || '自定义角色'}
                </small>
              </div>
              {!role.system && (
                <Can permission={PERMISSIONS.roleManage}>
                  <Button size="mini" onClick={() => setEditingRole(role)}>
                    编辑
                  </Button>
                  <Button
                    size="mini"
                    color="danger"
                    fill="none"
                    onClick={() => setRemoving(role)}
                  >
                    删除
                  </Button>
                </Can>
              )}
            </div>
          ))}
        </>
      )}
      <MemberForm
        open={memberOpen}
        onClose={() => setMemberOpen(false)}
        onSaved={refresh}
      />
      <RoleForm
        open={roleOpen}
        onClose={() => setRoleOpen(false)}
        onSaved={refresh}
      />
      <RoleForm
        role={editingRole}
        open={!!editingRole}
        onClose={() => setEditingRole(null)}
        onSaved={refresh}
      />
      <ConfirmSheet
        open={!!removing}
        title={removing && 'username' in removing ? '移除成员' : '删除角色'}
        description={
          removing && 'username' in removing
            ? '移除后该账号无法继续访问。'
            : '角色下仍有活跃成员时后端会阻止删除。'
        }
        loading={removeMember.isPending || deleteRole.isPending}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          if ('username' in removing) removeMember.mutate({ id: removing.id });
          else deleteRole.mutate({ id: removing.id });
        }}
      />
    </ModuleLayout>
  );
}
