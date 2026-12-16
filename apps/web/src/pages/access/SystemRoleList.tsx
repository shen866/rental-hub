import { Button, Tag, type SwipeActionProps } from 'antd-mobile';
import { AddOutline } from 'antd-mobile-icons';
import type { SystemRoleDto } from '@rental-hub/api-client';
import SystemListRow from './SystemListRow';

/** 内置身份只读，自定义角色点行查看，侧滑操作仅向有权管理该角色的人开放。 */
export default function SystemRoleList({
  roles,
  can,
  onView,
  onCreate,
  onDelete,
}: {
  roles: SystemRoleDto[];
  can: (key: string) => boolean;
  onView: (id: string) => void;
  onCreate: (draft: Partial<SystemRoleDto>) => void;
  onDelete: (role: SystemRoleDto) => void;
}) {
  const canCreate = can('roleCreate');
  const rows = roles.map((role) => {
    const actions: SwipeActionProps['rightActions'] = [];
    const withinScope = role.permissions.every(can);
    if (withinScope && canCreate) {
      actions.push({
        key: 'copy',
        text: '复制角色',
        color: 'primary',
        onClick: () =>
          onCreate({
            name: role.name + '副本',
            description: role.description,
            permissions: role.permissions,
          }),
      });
    }
    if (withinScope && !role.assigned && can('roleDelete')) {
      actions.push({
        key: 'delete',
        text: '删除角色',
        color: 'danger',
        onClick: () => onDelete(role),
      });
    }
    return { role, actions };
  });
  const hasActions = rows.some((row) => row.actions.length);
  return (
    <section aria-label="系统角色">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-ui-secondary text-muted tabular-nums">
          自定义角色 {roles.length.toLocaleString('zh-CN')} 个
        </span>
        {canCreate && (
          <Button color="primary" size="small" onClick={() => onCreate({})}>
            <AddOutline aria-hidden="true" /> 新建角色
          </Button>
        )}
      </div>
      <div className="continuous-list card-frame overflow-hidden bg-surface">
        <div className="continuous-list-row continuous-list-padded bg-surface-info">
          <div className="flex items-center gap-2">
            <strong className="record-title">系统管理员</strong>
            <Tag className="status-tag" color="var(--brand-ink)">
              内置
            </Tag>
          </div>
          <p className="mt-1 mb-0 text-ui-meta text-muted">
            全部系统功能 · 仅可交接
          </p>
        </div>
        {rows.map(({ role, actions }) => (
          <SystemListRow
            key={role.id}
            label={'查看角色详情 ' + role.name}
            actions={actions}
            onView={() => onView(role.id)}
          >
            <div className="min-w-0 flex-1">
              <strong className="record-title block truncate">
                {role.name}
              </strong>
              <div className="mt-1 flex items-center text-ui-meta text-muted tabular-nums">
                <span className="shrink-0">
                  {role.permissions.length} 项权限
                </span>
                {role.description && (
                  <span className="truncate"> · {role.description}</span>
                )}
              </div>
            </div>
            <span className="shrink-0 text-ui-secondary text-brand-ink font-semibold tabular-nums">
              {role.assigned.toLocaleString('zh-CN')} 人
            </span>
          </SystemListRow>
        ))}
      </div>
      {hasActions && (
        <p className="supporting-text mt-3">向左滑动或拖动角色可查看操作。</p>
      )}
    </section>
  );
}
