import { Dialog } from 'antd-mobile';
import { LockOutline, TeamOutline } from 'antd-mobile-icons';
import type { Role } from '@rental-hub/api-client';
import RecordActions from '../../../../components/RecordActions/RecordActions';
import styles from './RoleListItem.module.css';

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
      className={styles.roleSwipe}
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
      <div className={styles.roleContent}>
        <span
          className={`${styles.roleIcon} ${role.system ? styles.systemRoleIcon : ''}`}
        >
          <Icon aria-hidden="true" />
        </span>
        <div className={styles.roleBody}>
          <div className={styles.roleHeading}>
            <h3>{role.name}</h3>
            <span className={styles.permissionBadge}>
              {role.permissions.includes('*')
                ? '全部权限'
                : `${role.permissions.length} 项权限`}
            </span>
          </div>
          <p className={styles.roleDescription}>
            {role.description ?? '未填写角色说明'}
          </p>
          <div className={styles.roleMeta}>
            <span>{role.system ? '系统预置角色' : '自定义角色'}</span>
            {invalid && <span className={styles.invalidBadge}>含无效权限</span>}
          </div>
        </div>
      </div>
    </RecordActions>
  );
}
