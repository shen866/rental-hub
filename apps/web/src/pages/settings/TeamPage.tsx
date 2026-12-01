import { Tabs } from '../../components/FieldControls';
import PageHeader from '../../components/PageHeader';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import Section from '../../components/Section';
import StaffPanel from './StaffPanel';
import RolePanel from './RolePanel';
import layoutStyles from '../../styles/layout.module.css';

/** 员工和角色权限配置入口。 */
export default function TeamPage() {
  const { user } = useAuth();

  const pageHeader = <PageHeader title={'员工与角色'} back={'/more'} />;
  const canManageUsers = hasPermission(user, 'user:manage');
  const canManageRoles = hasPermission(user, 'role:manage');
  if (!canManageUsers && !canManageRoles) {
    return (
      <div className={layoutStyles.page}>
        {pageHeader}
        <Section title="员工与角色">
          <p className={layoutStyles.emptyHint}>
            当前账号没有管理成员或角色的权限。
          </p>
        </Section>
      </div>
    );
  }
  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <Tabs>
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
