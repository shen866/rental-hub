import { Dialog } from 'antd-mobile';
import { LockOutline, TeamOutline } from 'antd-mobile-icons';
import type { Role } from '@rental-hub/api-client';
import RecordActions from '../../../../components/RecordActions/RecordActions';

/** 角色管理列表项，突出角色类型、权限规模和滑动维护操作。 */
export default function RoleListItem({
  role,
  invalid,
  deleting,
  onRepair,
  onHistory,
  onEdit,
  onDelete,
}: {
  role: Role;
  invalid: boolean;
  deleting: boolean;
  onRepair: () => void;
  onHistory: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const Icon = role.system ? LockOutline : TeamOutline;

  return (
    <RecordActions
      className="overflow-hidden [-webkit-user-select:none] select-none bg-surface card-frame border border-solid
        border-line rounded-ui-card shadow-ui-card"
      rightActions={[
        ...(invalid
          ? [
              {
                key: 'repair',
                text: '修复权限',
                color: 'warning',
                onClick: onRepair,
              },
            ]
          : []),
        { key: 'history', text: '历史', color: 'primary', onClick: onHistory },
        ...(!role.system
          ? [
              {
                key: 'edit',
                text: '编辑',
                color: 'primary',
                onClick: onEdit,
              },
              {
                key: 'delete',
                text: deleting ? '删除中' : '删除',
                color: 'danger',
                onClick: () => {
                  if (deleting) return;
                  void Dialog.confirm({
                    content: `确认删除角色“${role.name}”？仍有成员使用时后端会拒绝删除。`,
                  }).then((confirmed) => {
                    if (confirmed) onDelete();
                  });
                },
              },
            ]
          : []),
      ]}
    >
      <div className="flex items-start gap-3 p-4 bg-surface">
        <span
          className={`grid flex-none inline-9.5 block-9.5 place-items-center rounded-[12px] bg-surface-info text-primary text-[20px] ${role.system ? '[background:color-mix(in_srgb,var(--accent-purple)_12%,var(--surface))] [color:var(--accent-purple)]' : ''}`}
        >
          <Icon aria-hidden="true" />
        </span>
        <div className="flex-1 min-inline-0">
          <div className="flex flex-wrap items-center justify-between gap-y-1 gap-x-2 [&_h3]:min-inline-0 [&_h3]:[overflow-wrap:anywhere]">
            <h3>{role.name}</h3>
            <span className="flex-none py-0.5 px-2 rounded-[999px] bg-surface-info text-primary text-ui-caption leading-ui-body">
              {role.permissions.includes('*')
                ? '全部权限'
                : `${role.permissions.length} 项权限`}
            </span>
          </div>
          <p className="mbs-1 text-muted text-ui-meta leading-ui-body [overflow-wrap:anywhere]">
            {role.description ?? '未填写角色说明'}
          </p>
          <div className="flex flex-wrap items-center gap-y-1 gap-x-2 mbs-2 text-muted text-ui-caption leading-ui-body">
            <span>{role.system ? '系统预置角色' : '自定义角色'}</span>
            {invalid && (
              <span className="[color:var(--adm-color-danger)]">
                含无效权限
              </span>
            )}
          </div>
        </div>
      </div>
    </RecordActions>
  );
}
