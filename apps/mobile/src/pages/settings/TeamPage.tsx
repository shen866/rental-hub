import { Tabs } from 'antd-mobile';
import { usePageTitle } from '../../components/AppHeader';
import StaffPanel from './StaffPanel';
import RolePanel from './RolePanel';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';

/** 员工和角色权限配置入口。 */
export default function TeamPage() {
  usePageTitle('员工与角色', '/settings');
  const { user } = useAuth();
  const canManageUsers = hasPermission(user, 'user:manage');
  const canManageRoles = hasPermission(user, 'role:manage');
  if (!canManageUsers && !canManageRoles) {
    return (
      <div className="page">
        <Section title="员工与角色">
          <p className="empty-hint">当前账号没有管理成员或角色的权限。</p>
        </Section>
      </div>
    );
  }
  return (
    <div className="page">
      <Tabs className="mobile-tabs">
        {canManageUsers && (
          <Tabs.Tab title="系统成员" key="staff">
            <StaffPanel />
          </Tabs.Tab>
        )}
        {canManageRoles && (
          <Tabs.Tab title="角色权限" key="roles">
            <RolePanel />
          </Tabs.Tab>
        )}
      </Tabs>
    </div>
  );
}
