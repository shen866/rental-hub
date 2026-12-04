import { Card, Tabs, NavBar } from 'antd-mobile';
import { useState } from 'react';
import usePageBack from '../../../hooks/usePageBack';
import { useAuth } from '../../../auth/AuthContext';
import { hasPermission } from '../../../lib/permissions';
import StaffPanel from './staff/StaffPanel';
import RolePanel from './roles/RolePanel';

/** 员工和角色权限配置入口。 */
export default function TeamPage() {
  const goBack = usePageBack();
  const { user } = useAuth();

  const [selected, setSelected] = useState('staff');
  const [visited, setVisited] = useState<string[]>([]);
  const pageHeader = (
    <header className="page-header">
      <NavBar
        className="[--height:var(--page-header-nav-height)]"
        onBack={() => goBack('/more')}
      >
        <h1>员工与角色</h1>
      </NavBar>
    </header>
  );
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
      <div className="flex flex-col gap-(--section-gap)">
        {pageHeader}
        <Card
          className="card-frame border border-solid border-line rounded-ui-card shadow-ui-card"
          headerClassName="section-heading"
          title={<h2>员工与角色</h2>}
        >
          <p className="text-muted text-ui-secondary leading-ui-body">
            当前账号没有管理成员或角色的权限。
          </p>
        </Card>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-(--section-gap)">
      {pageHeader}
      <Tabs
        className="content-tabs"
        aria-label="员工与角色"
        activeKey={active}
        onChange={changeTab}
      >
        {items.map(({ key, title }) => (
          <Tabs.Tab className="tab-item" key={key} title={title} />
        ))}
      </Tabs>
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
