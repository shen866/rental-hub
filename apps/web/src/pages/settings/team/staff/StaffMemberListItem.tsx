import { Tag, ActionSheet, Button, Dialog } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import type { User } from '@rental-hub/api-client';
import { mobileStatusColor } from '../../../../lib/status-color';
import useTransferOwnership from './useTransferOwnership';
import statusStyles from '../../../../styles/status-tag.module.css';
import styles from './StaffMemberListItem.module.css';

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
  const transferOwnership = useTransferOwnership(member);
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

  /** 只列出当前成员允许执行的管理操作。 */
  function openMemberActions() {
    ActionSheet.show({
      extra: member.username,
      cancelText: '取消',
      closeOnAction: true,
      actions: [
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
                onClick: transferOwnership,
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
      ],
    });
  }

  return (
    <div className={styles.memberCard}>
      <span className={styles.memberAvatar}>
        <UserOutline aria-hidden="true" />
      </span>
      <div className={styles.memberIdentity}>
        <div className={styles.memberName}>
          <h3>{member.username}</h3>
          {current ? (
            <span className={styles.currentBadge}>当前用户</span>
          ) : (
            <Tag
              className={statusStyles.statusTag}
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
        <span className={styles.memberRoleName}>{currentRole}</span>
      </div>
      {!current && (manageable || canTransfer) && (
        <Button
          size="small"
          disabled={updating || removing}
          onClick={openMemberActions}
        >
          管理
        </Button>
      )}
    </div>
  );
}
