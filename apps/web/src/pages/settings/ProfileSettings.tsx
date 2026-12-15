import { List } from 'antd-mobile';
import {
  BillOutline,
  LockOutline,
  SetOutline,
  TeamOutline,
} from 'antd-mobile-icons';
import { BusinessLink, useBusinessNavigate } from '../../lib/businessRoutes';
import { useAuth } from '../../auth/AuthContext';

import { hasPermission } from '../../lib/permissions';
import styles from './SettingsMenu.module.css';

/** 个人中心直接提供团队偏好、系统设置和账号安全入口。 */
export default function ProfileSettings() {
  const navigate = useBusinessNavigate();
  const { user } = useAuth();
  const canManageUsers = hasPermission(user, 'user:manage');
  const canManageTeam = canManageUsers || hasPermission(user, 'role:manage');
  const canManageSettings = hasPermission(user, 'settings:manage');
  return (
    <section>
      <h2 className={styles.heading}>账号与安全</h2>
      <List
        className={`continuous-list continuous-list-native ${styles.list}`}
        data-density="compact"
      >
        <List.Item
          className="continuous-list-row"
          prefix={<LockOutline className={styles.icon} />}
          onClick={() => void navigate('/settings/password')}
          arrow
        >
          修改密码
        </List.Item>
      </List>
      {(canManageTeam || canManageSettings) && (
        <>
          <h2 className={styles.heading}>团队与设置</h2>
          <List
            className={`continuous-list continuous-list-native ${styles.list}`}
            data-density="compact"
          >
            {canManageTeam && (
              <List.Item
                className="continuous-list-row"
                prefix={<TeamOutline className={styles.icon} />}
                onClick={() => void navigate('/settings/team')}
                arrow
              >
                员工与角色
              </List.Item>
            )}
            {canManageSettings && (
              <List.Item
                className="continuous-list-row"
                prefix={<SetOutline className={styles.icon} />}
                onClick={() => void navigate('/settings/system')}
                arrow
              >
                系统设置
              </List.Item>
            )}
            {hasPermission(user, '*') && (
              <List.Item
                className="continuous-list-row"
                prefix={<SetOutline className={styles.icon} />}
                onClick={() => void navigate('/settings/import-model')}
                arrow
              >
                智能导入大模型
              </List.Item>
            )}
            {canManageSettings && (
              <BusinessLink
                to="/settings/fee-types"
                className="continuous-list-row text-inherit no-underline"
              >
                <List.Item
                  prefix={<BillOutline className={styles.icon} />}
                  arrow
                >
                  合同内附加费类型
                </List.Item>
              </BusinessLink>
            )}
          </List>
        </>
      )}
    </section>
  );
}
