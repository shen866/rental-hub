import { permissionDetails } from './permission-details';
import Form from '../../../../components/Form';
import FullPageTaskLayout from '../../../../components/FullPageTaskLayout';
import { AddOutline, CheckOutline } from 'antd-mobile-icons';
import { TextArea, Input, Button, InfiniteScroll, Toast } from 'antd-mobile';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useRolesControllerCreateRole,
  useRolesControllerDeleteRole,
  useRolesControllerInvalidPermissions,
  rolesControllerListRoles,
  getRolesControllerListRolesQueryKey,
  includePermissionRequirements,
  useRolesControllerPermissionCatalog,
  useRolesControllerRepairPermissions,
  useRolesControllerUpdateRole,
} from '@rental-hub/api-client';
import type { Role } from '@rental-hub/api-client';
import EntityPicker from '../../../../components/EntityPicker/EntityPicker';
import useCardList from '../../../../hooks/useCardList';
import AsyncContent from '../../../../components/AsyncContent/AsyncContent';
import { getErrorMessage } from '../../../../lib/format';
import RoleListItem from './RoleListItem';
import RolePermissionHistoryPopup from './RolePermissionHistoryPopup';

const PAGE_SIZE = 20;

const moduleLabels: Record<string, string> = {
  apartment: '公寓',
  room: '房间',
  meter: '抄表',
  payment: '收付款',
  checkout: '退房结算',
  work_order: '工单',
  lease: '租约',
  contract: '合同',
  bill: '账单',
  deposit: '押金',
  landlord: '房东',
  master_lease: '拿房合同',
  expense: '应付',
  ledger: '经营概览',
  disbursement: '付款',
};

function permissionModule(option: { value: string }) {
  return moduleLabels[option.value.split(':')[0]] ?? '其他权限';
}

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
    ...(permissionDetails[permission] ?? { label: '未命名权限' }),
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
      <div className="flex flex-col gap-3">
        <div
          className="[--field-trigger-text-margin-inline-end:auto] [--metric-label-margin-inline-end:auto] flex
          items-center justify-end gap-2 min-h-11"
        >
          <Button
            size="small"
            fill="none"
            className="brand-foreground"
            color="primary"
            onClick={() => open(null)}
          >
            <AddOutline aria-hidden="true" />
            新建
          </Button>
        </div>
        {invalidRoles.data?.data.length ? (
          <p className="supporting-text">
            检测到 {invalidRoles.data.data.length}
            个角色含无效权限，请逐个修复并填写原因。
          </p>
        ) : null}
        <AsyncContent
          loading={roles.isLoading}
          error={roles.isFetchNextPageError ? null : roles.error}
          empty={!items.length}
          emptyDescription="暂无角色"
          emptyHint="使用上方「新建」设置角色权限"
          onRetry={() => void roles.refetch()}
        >
          <div className="card-grid items-start gap-3">
            {items.map((role) => (
              <RoleListItem
                key={role.id}
                role={role}
                invalid={invalidRoleIds.has(role.id)}
                deleting={
                  deleteRole.isPending && deleteRole.variables?.id === role.id
                }
                onRepair={() => setRepairing(role)}
                onHistory={() => setHistoryRoleId(role.id)}
                onEdit={() => open(role)}
                onDelete={() => deleteRole.mutate({ id: role.id })}
              />
            ))}
          </div>
        </AsyncContent>
        {total > PAGE_SIZE && !!roles.data?.data.items.length && (
          <InfiniteScroll
            key={roles.listKey}
            hasMore={roles.hasNextPage}
            loadMore={roles.loadMore}
          />
        )}
      </div>
      <FullPageTaskLayout
        label={editing ? '编辑角色' : '新建角色'}
        visible={visible}
        onClose={() => setVisible(false)}
      >
        <Form
          initialValues={{
            name: editing?.name ?? '',
            description: editing?.description ?? '',
            permissions: editing?.permissions ?? [],
          }}
          onFinish={submitRole}
          footer={
            <Form.Submit
              size="small"
              color="primary"

              loading={createRole.isPending || updateRole.isPending}
              disabled={createRole.isPending || updateRole.isPending}
            >
              <CheckOutline aria-hidden="true" />
              保存角色
            </Form.Submit>
          }
        >
          <Form.Item name="name" label="角色名称" rules={[{ required: true }]}>
            <Input className="field-input" />
          </Form.Item>
          <Form.Item name="description" label="角色说明">
            <TextArea rows={3} showCount className="field-textarea" />
          </Form.Item>
          <Form.Item
            name="permissions"
            normalize={includePermissionRequirements}
            label="权限配置"
          >
            <EntityPicker
              title="选择权限"
              multiple
              options={options}
              groupLabel={permissionModule}
              searchPlaceholder="搜索模块或权限"
            />
          </Form.Item>
        </Form>
      </FullPageTaskLayout>
      <FullPageTaskLayout
        label="修复角色权限"
        visible={repairing !== null}
        onClose={() => setRepairing(null)}
      >
        <p className="supporting-text form-hint">
          {repairing?.name}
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
              <Form.Submit
                size="small"
                color="primary"

                loading={repairPermissions.isPending}
                disabled={repairPermissions.isPending}
              >
                <CheckOutline aria-hidden="true" />
                保存修复
              </Form.Submit>
            }
          >
            <Form.Item
              name="permissions"
              normalize={includePermissionRequirements}
              label="有效权限"
            >
              <EntityPicker
                title="选择权限"
                multiple
                options={options}
                groupLabel={permissionModule}
                searchPlaceholder="搜索模块或权限"
              />
            </Form.Item>
            <Form.Item
              name="reason"
              label="修复原因"
              rules={[{ required: true, whitespace: true }]}
            >
              <TextArea
                rows={3}
                showCount
                className="field-textarea"
                maxLength={500}
              />
            </Form.Item>
          </Form>
        )}
      </FullPageTaskLayout>
      <RolePermissionHistoryPopup
        roleId={historyRoleId}
        visible={Boolean(historyRoleId)}
        onClose={() => setHistoryRoleId('')}
      />
    </>
  );
}
