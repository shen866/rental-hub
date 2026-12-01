import { LockOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { Dialog, List } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import ActionButton from '../../components/ActionButton';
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
      {canMigrate && (
        <section>
          <h2 className={myPageStyles.groupTitle}>数据管理</h2>
          <List className={myPageStyles.settingsList}>
            <List.Item
              className={myPageStyles.settingCard}
              prefix={
                <UnorderedListOutline className={myPageStyles.menuIcon} />
              }
              onClick={() => void navigate('/imports/migration')}
            >
              数据迁移
            </List.Item>
          </List>
        </section>
      )}
      <ActionButton
        icon={<LockOutline />}
        className={myPageStyles.dangerZone}
        block
        color="danger"
        fill="outline"
        onClick={() => void logout()}
      >
        退出登录
      </ActionButton>
    </div>
  );
}
