import {
  BillOutline,
  HandPayCircleOutline,
  LockOutline,
  PayCircleOutline,
  UploadOutline,
} from 'antd-mobile-icons';
import { Button, Dialog, List } from 'antd-mobile';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ProfileHeader from './ProfileHeader';
import ProfileSettings from './ProfileSettings';
import layoutStyles from '../../styles/layout.module.css';
import myPageStyles from './MyPage.module.css';

/** 我的：账号与设置，以及组织的数据管理入口。 */
export default function MyPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const canViewExpenses = hasPermission(user, 'expense:view');
  const canViewFlows = hasPermission(user, 'bill:view') || canViewExpenses;
  const canViewDeposits =
    hasPermission(user, 'deposit:view') ||
    hasPermission(user, 'master_lease:view');
  const canMigrate =
    hasPermission(user, 'import:manage') || hasPermission(user, 'data:export');
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
      void navigate('/login', { replace: true });
    }
  };
  return (
    <div className={layoutStyles.page}>
      <ProfileHeader />
      <ProfileSettings />
      {(canViewFlows || canViewDeposits || canMigrate) && (
        <section>
          <h2 className={myPageStyles.groupTitle}>数据管理</h2>
          <List
            className={`${myPageStyles.settingsList} ${myPageStyles.dataList}`}
          >
            {canViewFlows && (
              <Link to="/payments" className={myPageStyles.menuLink}>
                <List.Item
                  className={myPageStyles.settingCard}
                  prefix={
                    <PayCircleOutline className={myPageStyles.menuIcon} />
                  }
                  arrow
                >
                  收支流水
                </List.Item>
              </Link>
            )}
            {canViewExpenses && (
              <Link to="/expenses" className={myPageStyles.menuLink}>
                <List.Item
                  className={myPageStyles.settingCard}
                  prefix={
                    <HandPayCircleOutline className={myPageStyles.menuIcon} />
                  }
                  arrow
                >
                  应付支出
                </List.Item>
              </Link>
            )}
            {canViewDeposits && (
              <List.Item
                className={myPageStyles.settingCard}
                prefix={<BillOutline className={myPageStyles.menuIcon} />}
                onClick={() => void navigate('/deposits')}
                arrow
              >
                押金台账
              </List.Item>
            )}
            {canMigrate && (
              <List.Item
                className={myPageStyles.settingCard}
                prefix={<UploadOutline className={myPageStyles.menuIcon} />}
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
    </div>
  );
}
