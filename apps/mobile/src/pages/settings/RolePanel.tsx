import {
  Button,
  Dialog,
  Form,
  Input,
  Popup,
  Selector,
  Toast,
} from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRolesControllerCreateRole,
  useRolesControllerDeleteRole,
  useRolesControllerInvalidPermissions,
  useRolesControllerListRoles,
  useRolesControllerPermissionCatalog,
  useRolesControllerRepairPermissions,
  useRolesControllerUpdateRole,
} from '@rental-hub/api-client';
import type { Role } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import Section from '../../components/Section';
import { getErrorMessage } from '../../lib/format';
import RolePermissionHistoryPopup from './RolePermissionHistoryPopup';

const PAGE_SIZE = 20;

interface RoleForm {
  name: string;
  description?: string;
  permissions: string[];
}

/** 创建和维护角色，提供无效权限修复与权限变更审计查看。 */
export default function RolePanel() {
  const [editing, setEditing] = useState<Role | null>(null);
  const [repairing, setRepairing] = useState<Role | null>(null);
  const [historyRoleId, setHistoryRoleId] = useState('');
  const [visible, setVisible] = useState(false);
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const roles = useRolesControllerListRoles({ page, pageSize: PAGE_SIZE });
  const catalog = useRolesControllerPermissionCatalog();
  const invalidRoles = useRolesControllerInvalidPermissions();
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['/api/v1/staff/roles'] });
  };
  const onError = (error: unknown) =>
    Toast.show({ icon: 'fail', content: getErrorMessage(error) });
  const onSaved = async () => {
    Toast.show({ icon: 'success', content: '角色权限已保存' });
    setVisible(false);
    setEditing(null);
    await refresh();
  };
  const createRole = useRolesControllerCreateRole({
    mutation: { onSuccess: onSaved, onError },
  });
  const updateRole = useRolesControllerUpdateRole({
    mutation: { onSuccess: onSaved, onError },
  });
  const deleteRole = useRolesControllerDeleteRole({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '角色已删除' });
        await refresh();
      },
      onError,
    },
  });
  const repairPermissions = useRolesControllerRepairPermissions({
    mutation: {
      onSuccess: async () => {
        Toast.show({ icon: 'success', content: '无效权限已修复' });
        setRepairing(null);
        await refresh();
      },
      onError,
    },
  });
  const items = roles.data?.data.items ?? [];
  const total = roles.data?.data.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const invalidRoleIds = new Set(
    (invalidRoles.data?.data ?? []).map((role) => role.id),
  );
  const options = (catalog.data?.data ?? []).map((permission) => ({
    label: permission,
    value: permission,
  }));
  const open = (role: Role | null) => {
    setEditing(role);
    setVisible(true);
  };
  const submitRole = (values: RoleForm) => {
    if (editing) updateRole.mutate({ id: editing.id, data: values });
    else createRole.mutate({ data: values });
  };

  return (
    <>
      <Section
        title="角色权限"
        extra={
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => open(null)}
          >
            <AddOutline /> 新建
          </Button>
        }
      >
        {invalidRoles.data?.data.length ? (
          <p className="empty-hint">
            检测到 {invalidRoles.data.data.length}{' '}
            个角色含无效权限，请逐个修复并填写原因。
          </p>
        ) : null}
        <AsyncContent
          loading={roles.isLoading}
          error={roles.error}
          empty={!items.length}
          onRetry={() => void roles.refetch()}
        >
          <div className="record-list">
            {items.map((role) => (
              <div className="record-row" key={role.id}>
                <div className="record-row-main">
                  <div>
                    <div className="record-row-title">{role.name}</div>
                    <div className="record-row-description">
                      {role.description ??
                        (role.system ? '系统预置角色' : '自定义角色')}
                    </div>
                  </div>
                  <div className="inline-actions">
                    {invalidRoleIds.has(role.id) && (
                      <Button
                        size="small"
                        color="warning"
                        onClick={() => setRepairing(role)}
                      >
                        修复权限
                      </Button>
                    )}
                    <Button
                      size="small"
                      fill="none"
                      onClick={() => setHistoryRoleId(role.id)}
                    >
                      历史
                    </Button>
                    {!role.system && (
                      <>
                        <Button
                          size="small"
                          fill="none"
                          onClick={() => open(role)}
                        >
                          编辑
                        </Button>
                        <Button
                          size="small"
                          color="danger"
                          fill="none"
                          loading={
                            deleteRole.isPending &&
                            deleteRole.variables?.id === role.id
                          }
                          disabled={deleteRole.isPending}
                          onClick={async () => {
                            if (
                              await Dialog.confirm({
                                content: `确认删除角色“${role.name}”？仍有成员使用时后端会拒绝删除。`,
                              })
                            )
                              deleteRole.mutate({ id: role.id });
                          }}
                        >
                          删除
                        </Button>
                      </>
                    )}
                  </div>
                </div>
                <div className="record-row-description">
                  {role.permissions.includes('*')
                    ? '全部权限'
                    : `${role.permissions.length} 项权限`}
                </div>
              </div>
            ))}
          </div>
        </AsyncContent>
        {total > PAGE_SIZE && (
          <div className="inline-actions pagination-actions">
            <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              上一页
            </Button>
            <span className="metric-label">
              第 {page} / {pageCount} 页 · 共 {total} 个角色
            </span>
            <Button
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              下一页
            </Button>
          </div>
        )}
      </Section>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">{editing ? '编辑角色' : '新建角色'}</h2>
          <Form
            initialValues={{
              name: editing?.name ?? '',
              description: editing?.description ?? '',
              permissions: editing?.permissions ?? [],
            }}
            onFinish={submitRole}
            footer={
              <Button
                block
                color="primary"
                type="submit"
                loading={createRole.isPending || updateRole.isPending}
                disabled={createRole.isPending || updateRole.isPending}
              >
                保存角色
              </Button>
            }
          >
            <Form.Item
              name="name"
              label="角色名称"
              rules={[{ required: true }]}
            >
              <Input />
            </Form.Item>
            <Form.Item name="description" label="角色说明">
              <Input />
            </Form.Item>
            <Form.Item name="permissions" label="权限配置">
              <Selector
                className="mobile-selector"
                multiple
                options={options}
              />
            </Form.Item>
          </Form>
        </div>
      </Popup>
      <Popup
        visible={repairing !== null}
        onMaskClick={() => setRepairing(null)}
        onClose={() => setRepairing(null)}
        bodyClassName="bottom-sheet-body"
        showCloseButton
        destroyOnClose
      >
        <div className="form-popup">
          <h2 className="popup-title">修复角色权限</h2>
          <p className="popup-subtitle">
            {repairing?.name}{' '}
            含已失效的权限标识。请从后端权限目录重新选择，并记录修复原因。
          </p>
          {repairing && (
            <Form
              key={repairing.id}
              initialValues={{
                permissions: repairing.permissions.filter((permission) =>
                  options.some((option) => option.value === permission),
                ),
              }}
              onFinish={(values: { permissions: string[]; reason: string }) =>
                repairPermissions.mutate({
                  id: repairing.id,
                  data: {
                    permissions: values.permissions,
                    reason: values.reason.trim(),
                  },
                })
              }
              footer={
                <Button
                  block
                  color="primary"
                  type="submit"
                  loading={repairPermissions.isPending}
                  disabled={repairPermissions.isPending}
                >
                  保存修复
                </Button>
              }
            >
              <Form.Item name="permissions" label="有效权限">
                <Selector
                  className="mobile-selector"
                  multiple
                  options={options}
                />
              </Form.Item>
              <Form.Item
                name="reason"
                label="修复原因"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input maxLength={500} />
              </Form.Item>
            </Form>
          )}
        </div>
      </Popup>
      <RolePermissionHistoryPopup
        roleId={historyRoleId}
        visible={Boolean(historyRoleId)}
        onClose={() => setHistoryRoleId('')}
      />
    </>
  );
}
