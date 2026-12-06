import {
  BillOutline,
  EditSOutline,
  HandPayCircleOutline,
  LockOutline,
  PayCircleOutline,
  UploadOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Button, Dialog, List } from 'antd-mobile';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { moduleLabels } from '../../lib/navigation';
import ProfileEditorPopup from './ProfileEditorPopup';
import ProfileHeader from './ProfileHeader';
import ProfileSettings from './ProfileSettings';
import styles from './SettingsMenu.module.css';

/** 我的：账号与设置，以及组织的数据管理入口。 */
export default function MyPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [editing, setEditing] = useState(false);
  const canViewExpenses = hasPermission(user, 'expense:view');
  const canViewFlows = hasPermission(user, 'bill:view') || canViewExpenses;
  const canViewDeposits =
    hasPermission(user, 'deposit:view') ||
    hasPermission(user, 'master_lease:view');
  const canManagePeople = hasPermission(user, 'data:purge');
  const canMigrate =
    hasPermission(user, 'import:manage') || hasPermission(user, 'data:export');
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
      void navigate('/login', { replace: true });
    }
  };
  return (
    <PrimaryPageLayout
      title={moduleLabels.profile}
      actions={
        user && (
          <Button size="small" shape="rounded" onClick={() => setEditing(true)}>
            <EditSOutline aria-hidden="true" />
            编辑信息
          </Button>
        )
      }
    >
      <ProfileHeader />
      <ProfileSettings />
      {(canViewFlows || canViewDeposits || canMigrate || canManagePeople) && (
        <section>
          <h2 className={styles.heading}>数据管理</h2>
          <List className={styles.list} data-kind="data">
            {canViewFlows && (
              <Link to="/payments" className={styles.link}>
                <List.Item
                  className={styles.item}
                  prefix={<PayCircleOutline className={styles.icon} />}
                  arrow
                >
                  收支流水
                </List.Item>
              </Link>
            )}
            {canViewExpenses && (
              <Link to="/expenses" className={styles.link}>
                <List.Item
                  className={styles.item}
                  prefix={<HandPayCircleOutline className={styles.icon} />}
                  arrow
                >
                  应付支出
                </List.Item>
              </Link>
            )}
            {canViewDeposits && (
              <List.Item
                className={styles.item}
                prefix={<BillOutline className={styles.icon} />}
                onClick={() => void navigate('/deposits')}
                arrow
              >
                押金台账
              </List.Item>
            )}
            {canManagePeople && (
              <List.Item
                className={styles.item}
                prefix={<UserOutline className={styles.icon} />}
                onClick={() => void navigate('/people')}
                arrow
              >
                租客与房东档案
              </List.Item>
            )}
            {canMigrate && (
              <List.Item
                className={styles.item}
                prefix={<UploadOutline className={styles.icon} />}
                onClick={() => void navigate('/imports/migration')}
              >
                数据迁移
              </List.Item>
            )}
          </List>
        </section>
      )}
      <Button
        size="middle"
        block
        color="danger"
        fill="outline"
        onClick={() => void logout()}
      >
        <LockOutline aria-hidden="true" />
        退出登录
      </Button>
      {user && (
        <ProfileEditorPopup
          user={user}
          visible={editing}
          onClose={() => setEditing(false)}
        />
      )}
    </PrimaryPageLayout>
  );
}
