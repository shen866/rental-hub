import { List } from 'antd-mobile';
import { LockOutline, SetOutline, TeamOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import styles from './MyPage.module.css';
import { hasPermission } from '../../lib/permissions';

/** 个人中心直接提供团队偏好、系统设置和账号安全入口。 */
export default function ProfileSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManageUsers = hasPermission(user, 'user:manage');
  const canManageTeam = canManageUsers || hasPermission(user, 'role:manage');
  const canManageSettings = hasPermission(user, 'settings:manage');
  return (
    <section>
      <h2 className={styles.groupTitle}>账号与安全</h2>
      <List className={styles.settingsList}>
        <List.Item
          className={styles.settingCard}
          prefix={<LockOutline className={styles.menuIcon} />}
          onClick={() => void navigate('/settings/password')}
          arrow
        >
          修改密码
        </List.Item>
      </List>
      {(canManageTeam || canManageSettings) && (
        <>
          <h2 className={styles.groupTitle}>团队与设置</h2>
          <List className={styles.settingsList}>
            {canManageTeam && (
              <List.Item
                className={styles.settingCard}
                prefix={<TeamOutline className={styles.menuIcon} />}
                onClick={() => void navigate('/settings/team')}
                arrow
              >
                员工与角色
              </List.Item>
            )}
            {canManageSettings && (
              <List.Item
                className={styles.settingCard}
                prefix={<SetOutline className={styles.menuIcon} />}
                onClick={() => void navigate('/settings/system')}
                arrow
              >
                系统设置
              </List.Item>
            )}
          </List>
        </>
      )}
    </section>
  );
}
