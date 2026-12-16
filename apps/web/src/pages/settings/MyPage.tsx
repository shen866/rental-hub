import {
  BillOutline,
  EditSOutline,
  LockOutline,
  PayCircleOutline,
  UploadOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Button, Dialog, List } from 'antd-mobile';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import usePeopleAccess from '../people/usePeopleAccess';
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
  const canViewFlows =
    hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view');
  const canViewDeposits =
    hasPermission(user, 'deposit:view') ||
    hasPermission(user, 'master_lease:view');
  const { title: peopleTitle } = usePeopleAccess();
  const canMigrate =
    hasPermission(user, 'import:manage') || hasPermission(user, 'data:export');
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
    }
  };
  return (
    <PrimaryPageLayout
      title={moduleLabels.profile}
      actions={
        user && (
          <Button
            size="small"
            className="touch-action-button"
            onClick={() => setEditing(true)}
          >
            <EditSOutline aria-hidden="true" />
            编辑信息
          </Button>
        )
      }
    >
      <ProfileHeader />
      <ProfileSettings />
      {(canViewFlows || canViewDeposits || canMigrate || peopleTitle) && (
        <section>
          <h2 className={styles.heading}>数据管理</h2>
          <List
            className={`continuous-list continuous-list-native ${styles.list}`}
            data-density="compact"
            data-kind="data"
          >
            {canViewFlows && (
              <Link
                to="/payments"
                className="continuous-list-row text-inherit no-underline"
              >
                <List.Item
                  prefix={<PayCircleOutline className={styles.icon} />}
                  arrow
                >
                  收支流水
                </List.Item>
              </Link>
            )}
            {canViewDeposits && (
              <List.Item
                className="continuous-list-row"
                prefix={<BillOutline className={styles.icon} />}
                onClick={() => void navigate('/deposits')}
                arrow
              >
                押金台账
              </List.Item>
            )}
            {peopleTitle && (
              <List.Item
                className="continuous-list-row"
                prefix={<UserOutline className={styles.icon} />}
                onClick={() => void navigate('/people')}
                arrow
              >
                {peopleTitle}
              </List.Item>
            )}
            {canMigrate && (
              <List.Item
                className="continuous-list-row"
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
        className="touch-action-button text-status-error"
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
