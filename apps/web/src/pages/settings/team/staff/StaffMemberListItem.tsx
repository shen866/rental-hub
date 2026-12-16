import ActionCard from '../../../../components/ActionCard';
import usePopupTarget from '../../../../hooks/usePopupTarget';
import { Tag, ActionSheet, Dialog } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import type { User } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../../lib/status-color';
import { useState } from 'react';
import TransferOwnershipForm from './TransferOwnershipForm';

/** 员工管理列表项，展示账号与当前角色，管理操作集中在操作面板中。 */
export default function StaffMemberListItem({
  member,
  allowRemove,
  current,
  manageable,
  canTransfer,
  roleOptions,
  updating,
  removing,
  onRoleChange,
  onDisabledChange,
  onRemove,
}: {
  member: User;
  allowRemove: boolean;
  current: boolean;
  manageable: boolean;
  canTransfer: boolean;
  roleOptions: { code: string; label: string; value: string }[];
  updating: boolean;
  removing: boolean;
  onRoleChange: (ids: string[]) => void;
  onDisabledChange: (disabled: boolean) => void;
  onRemove: () => void;
}) {
  const [transferring, setTransferring] = useState(false);
  const [showTransfer, transition] = usePopupTarget(transferring);
  const currentRole =
    [member.role, ...(member.additionalRoles ?? [])]
      .filter((role) => role != null)
      .map((role) => role.name)
      .join('、') || '未分配角色';

  const openRoleActions = () => {
    if (updating || !roleOptions.length) return;
    const ids = [
      member.role?.id,
      ...(member.additionalRoles ?? []).map((role) => role.id),
    ].filter((id): id is string => !!id);
    ActionSheet.show({
      extra: '点选岗位以添加或移除',
      cancelText: '取消',
      closeOnAction: true,
      actions: roleOptions.map((role) => ({
        key: role.value,
        text: (ids.includes(role.value) ? '✓ ' : '') + role.label,
      })),
      onAction: ({ key }) => {
        const id = String(key);
        const next = ids.includes(id)
          ? ids.filter((item) => item !== id)
          : [...ids, id];
        const exclusive = roleOptions.find(
          (role) => role.code === 'partner',
        )?.value;
        if (next.length)
          onRoleChange(
            id === exclusive ? [id] : next.filter((item) => item !== exclusive),
          );
      },
    });
  };

  const actions =
    current || updating || removing
      ? []
      : [
          ...(manageable && roleOptions.length
            ? [{ key: 'role', text: '分配角色', onClick: openRoleActions }]
            : []),
          ...(manageable
            ? [
                {
                  key: 'status',
                  text: member.disabledAt ? '启用账号' : '停用账号',
                  onClick: () => onDisabledChange(!member.disabledAt),
                },
              ]
            : []),
          ...(canTransfer
            ? [
                {
                  key: 'transfer',
                  text: '转移所有权',
                  onClick: () => setTransferring(true),
                },
              ]
            : []),
          ...(manageable && allowRemove
            ? [
                {
                  key: 'remove',
                  text: '移除成员',
                  danger: true,
                  onClick: async () => {
                    const confirmed = await Dialog.confirm({
                      content: `确认移除成员“${member.username}”？此操作会删除该账号。`,
                    });
                    if (confirmed) onRemove();
                  },
                },
              ]
            : []),
        ];
  return (
    <>
      <ActionCard
        className="overflow-hidden bg-surface card-frame"
        aria-label={`员工 ${member.username} · ${member.account} 的操作`}
        actions={actions}
      >
        <div className="flex items-center gap-3">
          <span className="grid flex-none inline-10 block-10 place-items-center rounded-[50%] bg-surface-info text-primary text-[21px]">
            <UserOutline aria-hidden="true" />
          </span>
          <div
            className="flex-1 min-inline-0 [&_h3]:[overflow-wrap:anywhere] [&_p]:[overflow-wrap:anywhere] [&_p]:mbs-0.5
        [&_p]:text-muted [&_p]:text-ui-meta [&_p]:leading-ui-body"
          >
            <div className="flex items-center flex-wrap gap-1">
              <h3>{member.username}</h3>
              {current ? (
                <span className="flex-none py-1 px-2 rounded-[999px] bg-surface-info text-primary text-ui-caption leading-ui-body">
                  当前用户
                </span>
              ) : (
                <Tag
                  className="status-tag"
                  color={mobileStatusColor(
                    member.disabledAt ? 'DISABLED' : 'ENABLED',
                  )}
                  fill="outline"
                >
                  {member.disabledAt ? '已停用' : '已启用'}
                </Tag>
              )}
            </div>
            <p>{member.account}</p>
            <span className="inline-block mbs-1 text-primary text-ui-caption leading-ui-body">
              {currentRole}
            </span>
          </div>
        </div>
      </ActionCard>
      {showTransfer && (
        <TransferOwnershipForm
          transition={transition}
          member={member}
          onClose={() => setTransferring(false)}
        />
      )}
    </>
  );
}
