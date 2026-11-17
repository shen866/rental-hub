import useCardList from '../../hooks/useCardList';
import CardListLoader from '../../components/CardListLoader';
import { Button, Dialog, Form, Popup, Toast } from 'antd-mobile';
import { Input, Selector } from '../../components/FieldControls';
import { AddOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRolesControllerCreateRole,
  useRolesControllerDeleteRole,
  useRolesControllerInvalidPermissions,
  rolesControllerListRoles,
  getRolesControllerListRolesQueryKey,
  useRolesControllerPermissionCatalog,
  useRolesControllerRepairPermissions,
  useRolesControllerUpdateRole,
} from '@rental-hub/api-client';
import type { Role } from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import EntityCard from '../../components/EntityCard';
import { getErrorMessage } from '../../lib/format';
import RolePermissionHistoryPopup from './RolePermissionHistoryPopup';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import recordStyles from '../../styles/record.module.css';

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
  const queryClient = useQueryClient();
  const roles = useCardList(
    rolesControllerListRoles,
    getRolesControllerListRolesQueryKey,
    { pageSize: PAGE_SIZE },
  );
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
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => open(null)}
          >
            <AddOutline /> 新建
          </Button>
        </div>
        {invalidRoles.data?.data.length ? (
          <p className={layoutStyles.emptyHint}>
            检测到 {invalidRoles.data.data.length}{' '}
            个角色含无效权限，请逐个修复并填写原因。
          </p>
        ) : null}
        <AsyncContent
          loading={roles.isLoading}
          error={roles.isFetchNextPageError ? null : roles.error}
          empty={!items.length}
          onRetry={() => void roles.refetch()}
        >
          <div className={layoutStyles.entityList}>
            {items.map((role) => (
              <EntityCard
                key={role.id}
                title={role.name}
                subtitle={
                  role.description ??
                  (role.system ? '系统预置角色' : '自定义角色')
                }
                actions={
                  <>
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
                  </>
                }
              >
                <div className={recordStyles.recordRowDescription}>
                  {role.permissions.includes('*')
                    ? '全部权限'
                    : `${role.permissions.length} 项权限`}
                </div>
              </EntityCard>
            ))}
          </div>
        </AsyncContent>
        {total > PAGE_SIZE && <CardListLoader query={roles} />}
      </div>
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>
            {editing ? '编辑角色' : '新建角色'}
          </h2>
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
              <Selector multiple options={options} />
            </Form.Item>
          </Form>
        </div>
      </Popup>
      <Popup
        visible={repairing !== null}
        onMaskClick={() => setRepairing(null)}
        onClose={() => setRepairing(null)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        showCloseButton
        destroyOnClose
      >
        <div className={popupStyles.formPopup}>
          <h2 className={popupStyles.popupTitle}>修复角色权限</h2>
          <p className={popupStyles.popupSubtitle}>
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
                <Selector multiple options={options} />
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
