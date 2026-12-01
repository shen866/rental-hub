import { useState } from 'react';
import PageTabs from '../../components/PageTabs';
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

  const [selected, setSelected] = useState('staff');
  const [visited, setVisited] = useState<string[]>([]);
  const pageHeader = <PageHeader title={'员工与角色'} back={'/more'} />;
  const canManageUsers = hasPermission(user, 'user:manage');
  const canManageRoles = hasPermission(user, 'role:manage');
  const items = [
    ...(canManageUsers ? [{ key: 'staff', title: '系统成员' }] : []),
    ...(canManageRoles ? [{ key: 'roles', title: '角色权限' }] : []),
  ];
  const active =
    items.find((item) => item.key === selected)?.key ?? items[0]?.key;
  function changeTab(key: string) {
    setVisited((current) =>
      current.includes(active) ? current : [...current, active],
    );
    setSelected(key);
  }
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
      <PageTabs
        label="员工与角色"
        items={items}
        activeKey={active}
        onChange={changeTab}
      />
      {canManageUsers && (active === 'staff' || visited.includes('staff')) && (
        <div hidden={active !== 'staff'}>
          <StaffPanel />
        </div>
      )}
      {canManageRoles && (active === 'roles' || visited.includes('roles')) && (
        <div hidden={active !== 'roles'}>
          <RolePanel />
        </div>
      )}
    </div>
  );
}
