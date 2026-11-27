import StatusTag from '../../components/StatusTag';
import TransferOwnershipButton from './TransferOwnershipButton';
import { ActionSheet, Dialog, SwipeAction, Switch } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import type { User } from '@rental-hub/api-client';
import styles from './StaffPanel.module.css';

/** 员工管理列表项，展示账号与当前角色，分配和移除通过滑动操作完成。 */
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
  roleOptions: { label: string; value: string }[];
  updating: boolean;
  removing: boolean;
  onRoleChange: (roleId: string) => void;
  onDisabledChange: (disabled: boolean) => void;
  onRemove: () => void;
}) {
  const currentRole = member.role?.name ?? '未分配角色';

  const openRoleActions = () => {
    if (updating || !roleOptions.length) return;
    ActionSheet.show({
      extra: `${member.username} · 当前角色：${currentRole}`,
      cancelText: '取消',
      closeOnAction: true,
      actions: roleOptions.map((role) => ({
        key: role.value,
        text: role.label,
      })),
      onAction: ({ key }) => onRoleChange(String(key)),
    });
  };

  return (
    <SwipeAction
      className={styles.memberSwipe}
      rightActions={
        current || !manageable
          ? []
          : [
              ...(roleOptions.length
                ? [
                    {
                      key: 'role',
                      text: updating ? '更新中' : '分配角色',
                      color: 'primary',
                      onClick: openRoleActions,
                    },
                  ]
                : []),
              ...(allowRemove
                ? [
                    {
                      key: 'remove',
                      text: removing ? '移除中' : '移除',
                      color: 'danger',
                      onClick: () => {
                        if (removing) return;
                        void Dialog.confirm({
                          content: `确认移除成员“${member.username}”？此操作会删除该账号。`,
                        }).then((confirmed) => {
                          if (confirmed) onRemove();
                        });
                      },
                    },
                  ]
                : []),
            ]
      }
    >
      <div className={styles.memberContent}>
        <div className={styles.memberHeader}>
          <span className={styles.memberAvatar}>
            <UserOutline aria-hidden="true" />
          </span>
          <div className={styles.memberIdentity}>
            <h3>{member.username}</h3>
            <p>{member.account}</p>
            <span className={styles.memberRoleName}>{currentRole}</span>
          </div>
          {canTransfer && <TransferOwnershipButton member={member} />}
          {current ? (
            <span className={styles.currentBadge}>当前用户</span>
          ) : (
            <div className={styles.memberState}>
              <StatusTag
                status={member.disabledAt ? 'DISABLED' : 'ENABLED'}
                label={member.disabledAt ? '已停用' : '已启用'}
              />
              {manageable && (
                <Switch
                  checked={!member.disabledAt}
                  disabled={updating}
                  onChange={(checked) => onDisabledChange(!checked)}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </SwipeAction>
  );
}
