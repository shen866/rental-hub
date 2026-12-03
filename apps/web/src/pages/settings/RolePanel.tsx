import { AddOutline, CheckOutline } from 'antd-mobile-icons';
import { Input, Button, InfiniteScroll, Form, Popup, Toast } from 'antd-mobile';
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
import SheetFormLayout from '../../components/SheetFormLayout';
import SheetForm from '../../components/SheetForm';
import EntityPicker from '../../components/EntityPicker';
import useCardList from '../../hooks/useCardList';
import AsyncContent from '../../components/AsyncContent';
import { getErrorMessage } from '../../lib/format';
import RoleListItem from './RoleListItem';
import RolePermissionHistoryPopup from './RolePermissionHistoryPopup';
import fieldStyles from '../../styles/fields.module.css';
import layoutStyles from '../../styles/layout.module.css';
import popupStyles from '../../styles/popup.module.css';
import styles from './RolePanel.module.css';

const PAGE_SIZE = 20;
const permissionDetails: Record<
  string,
  { label: string; description: string }
> = {
  'meter:record': {
    label: '登记抄表',
    description: '按房间录入水表、电表读数，也可批量登记。',
  },
  'payment:collect': {
    label: '登记实收',
    description: '登记租客实付款，并按账单或租约分摊收款。',
  },
  'payment:refund': {
    label: '退款与冲正',
    description: '对原收款登记退款，或冲正错误的收款记录。',
  },
  'checkout:void': {
    label: '结算作废',
    description: '作废净收付金额为零的退房结算单。',
  },
  'work_order:accept': {
    label: '工单验收与支出确认',
    description: '验收已完成的工单，并确认相关支出。',
  },
  'contract_photo:delete': {
    label: '删除合同附件',
    description: '删除有误的合同附件。',
  },
  'apartment:view': {
    label: '公寓查看',
    description: '浏览公寓列表，查看单个公寓的详细资料。',
  },
  'apartment:manage': {
    label: '公寓管理',
    description: '新增公寓、编辑公寓资料或删除公寓。',
  },
  'bill:adjust': {
    label: '调整应收金额',
    description:
      '补收或减免账款、开具差额单、更正已入账读数、调整周期收费价格。',
  },
  'expense:adjust': {
    label: '调整或作废应付单',
    description: '调整已建应付金额，作废符合条件的应付单。',
  },
  'disbursement:pay': {
    label: '登记付款',
    description: '登记实际付款，包括创建手工支出时同步登记付款。',
  },
  'disbursement:correct': {
    label: '付款冲正与追回',
    description: '撤销错误付款流水，登记多付金额的实际追回。',
  },
  'room:view': {
    label: '房间查看',
    description: '查询房间列表，查看房间所属公寓和房间详情。',
  },
  'room:manage': {
    label: '房间管理',
    description:
      '新增、批量建房、修改房号、配置和目标租金，删除符合条件的房间。',
  },
  'lease:view': {
    label: '租约查看',
    description: '查看租约详情、合同附件和租客资料。',
  },
  'lease:manage': {
    label: '租约管理',
    description: '录入已签租约、维护租客资料和上传合同附件。',
  },
  'bill:view': {
    label: '账单查看',
    description: '查看账单明细、逾期情况和收款记录。',
  },
  'bill:manage': {
    label: '出账与登记收费项目',
    description: '生成到期账单、重试出账，登记或停用收费项目。',
  },
  'bill:void': {
    label: '作废费用',
    description: '作废账单中符合条件的费用明细。',
  },
  'bill:write_off': {
    label: '核销费用尾款',
    description: '核销单项费用中确认无法收回的余额。',
  },
  'contract:void': {
    label: '作废合同',
    description: '作废草稿状态或待收首款的租约。',
  },
  'meter:transition_confirm': {
    label: '确认换表或回零',
    description: '登记水电读数时确认换表或表计回零，另需登记抄表权限。',
  },
  'deposit:view': {
    label: '押金查看',
    description: '查询租客押金台账，查看押金状态和流水。',
  },
  'landlord:view': {
    label: '房东查看',
    description: '按姓名或手机号查找房东，查看房东详情。',
  },
  'landlord:manage': {
    label: '房东管理',
    description: '新增房东、编辑联系方式或删除房东档案。',
  },
  'master_lease:view': {
    label: '拿房合同查看',
    description: '查看拿房合同详情、付房东押金流水和清退进度。',
  },
  'master_lease:manage': {
    label: '拿房合同管理',
    description: '签订拿房合同，办理合同退房。',
  },
  'expense:view': {
    label: '应付查看',
    description: '查看应付明细、付款记录及按类别汇总的支出。',
  },
  'expense:manage': {
    label: '编制应付单',
    description: '在公寓登记支出，重试出账失败的租金应付。',
  },
  'ledger:view': {
    label: '经营概览查看',
    description: '按账期查看经营数据，核对单个公寓的毛利、水电差价和空置成本。',
  },
  'work_order:view': {
    label: '查看工单',
    description: '浏览工单列表，查看工单处理状态。',
  },
  'work_order:manage': {
    label: '管理工单',
    description: '创建工单、转派负责人或登记完工。',
  },
};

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
      <div className={layoutStyles.listContent}>
        <div className={layoutStyles.pageActions}>
          <Button
            size="small"
            fill="none"
            color="primary"
            onClick={() => open(null)}
          >
            <AddOutline aria-hidden="true" />
            新建
          </Button>
        </div>
        {invalidRoles.data?.data.length ? (
          <p className={layoutStyles.emptyHint}>
            检测到 {invalidRoles.data.data.length}
            个角色含无效权限，请逐个修复并填写原因。
          </p>
        ) : null}
        <AsyncContent
          loading={roles.isLoading}
          error={roles.isFetchNextPageError ? null : roles.error}
          empty={!items.length}
          onRetry={() => void roles.refetch()}
        >
          <div className={styles.roleList}>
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
      <Popup
        visible={visible}
        onMaskClick={() => setVisible(false)}
        onClose={() => setVisible(false)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        destroyOnClose
      >
        <SheetFormLayout
          title={editing ? '编辑角色' : '新建角色'}
          onClose={() => setVisible(false)}
        >
          <SheetForm
            initialValues={{
              name: editing?.name ?? '',
              description: editing?.description ?? '',
              permissions: editing?.permissions ?? [],
            }}
            onFinish={submitRole}
            submitAction={
              <Button
                size="small"
                color="primary"
                type="submit"
                loading={createRole.isPending || updateRole.isPending}
                disabled={createRole.isPending || updateRole.isPending}
              >
                <CheckOutline aria-hidden="true" />
                保存角色
              </Button>
            }
          >
            <Form.Item
              name="name"
              label="角色名称"
              rules={[{ required: true }]}
            >
              <Input className={fieldStyles.fieldInput} />
            </Form.Item>
            <Form.Item name="description" label="角色说明">
              <Input className={fieldStyles.fieldInput} />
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
          </SheetForm>
        </SheetFormLayout>
      </Popup>
      <Popup
        visible={repairing !== null}
        onMaskClick={() => setRepairing(null)}
        onClose={() => setRepairing(null)}
        bodyClassName={`${popupStyles.bottomSheetBody}`}
        destroyOnClose
      >
        <SheetFormLayout
          title="修复角色权限"
          onClose={() => setRepairing(null)}
        >
          <p className={popupStyles.popupSubtitle}>
            {repairing?.name}
            含已失效的权限标识。请从后端权限目录重新选择，并记录修复原因。
          </p>
          {repairing && (
            <SheetForm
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
              submitAction={
                <Button
                  size="small"
                  color="primary"
                  type="submit"
                  loading={repairPermissions.isPending}
                  disabled={repairPermissions.isPending}
                >
                  <CheckOutline aria-hidden="true" />
                  保存修复
                </Button>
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
                <Input className={fieldStyles.fieldInput} maxLength={500} />
              </Form.Item>
            </SheetForm>
          )}
        </SheetFormLayout>
      </Popup>
      <RolePermissionHistoryPopup
        roleId={historyRoleId}
        visible={Boolean(historyRoleId)}
        onClose={() => setHistoryRoleId('')}
      />
    </>
  );
}
