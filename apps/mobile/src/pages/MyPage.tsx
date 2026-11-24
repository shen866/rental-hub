import ActionButton from '../components/ActionButton';
import { LockOutline, UnorderedListOutline } from 'antd-mobile-icons';
import { Dialog, List } from 'antd-mobile';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import ProfileHeader from './ProfileHeader';
import ProfileSettings from './ProfileSettings';
import Section from '../components/Section';
import layoutStyles from '../styles/layout.module.css';
import myPageStyles from './MyPage.module.css';

/** 我的：账号与设置，以及组织的数据管理入口。 */
export default function MyPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const canImport = hasPermission(user, 'import:manage');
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
      {canImport && (
        <Section title="数据管理">
          <List>
            <List.Item
              prefix={<UnorderedListOutline />}
              description="导入并核对历史台账"
              onClick={() => void navigate('/imports/migration')}
            >
              数据迁入
            </List.Item>
          </List>
        </Section>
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
