import { TabBar } from 'antd-mobile';
import {
  AppOutline,
  BillOutline,
  FileOutline,
  UserOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import appShellStyles from './AppShell.module.css';

const tabs = [
  { key: '/', title: '工作台', icon: <AppOutline /> },
  { key: '/apartments', title: '房源', icon: <UnorderedListOutline /> },
  { key: '/leases', title: '租务', icon: <FileOutline /> },
  { key: '/bills', title: '账务', icon: <BillOutline /> },
  { key: '/more', title: '我的', icon: <UserOutline /> },
];

function getActiveTabKey(pathname: string) {
  if (
    pathname === '/' ||
    pathname.startsWith('/reminders') ||
    pathname === '/apartment-operations' ||
    pathname.startsWith('/landlords') ||
    pathname.startsWith('/tenants') ||
    pathname.startsWith('/investments')
  )
    return '/';
  if (
    pathname.startsWith('/apartments') ||
    pathname.startsWith('/rooms') ||
    pathname.startsWith('/master-leases')
  )
    return '/apartments';
  if (
    pathname.startsWith('/leases') ||
    pathname.startsWith('/checkouts') ||
    pathname.startsWith('/meter-readings') ||
    pathname.startsWith('/work-orders')
  )
    return '/leases';
  if (
    pathname.startsWith('/bills') ||
    pathname.startsWith('/expenses') ||
    pathname.startsWith('/payments')
  )
    return '/bills';
  return '/more';
}

/** 主应用框架，根据路由布局显示底部主导航。 */
export default function AppShell({
  hideBottomNav = false,
}: {
  hideBottomNav?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const visibleTabs = tabs.filter((tab) => {
    if (tab.key === '/') return true;
    if (tab.key === '/more') return true;
    if (tab.key === '/apartments')
      return (
        hasPermission(user, 'apartment:view') ||
        hasPermission(user, 'apartment:manage') ||
        hasPermission(user, 'master_lease:view') ||
        (hasPermission(user, 'master_lease:manage') &&
          hasPermission(user, 'apartment:view') &&
          hasPermission(user, 'landlord:view'))
      );
    if (tab.key === '/leases')
      return (
        hasPermission(user, 'lease:view') ||
        (hasPermission(user, 'lease:manage') &&
          hasPermission(user, 'room:view')) ||
        hasPermission(user, 'work_order:view') ||
        (hasPermission(user, 'work_order:manage') &&
          hasPermission(user, 'room:view')) ||
        hasPermission(user, 'bill:view') ||
        hasPermission(user, 'expense:view') ||
        hasPermission(user, 'master_lease:view')
      );
    if (tab.key === '/bills')
      return (
        hasPermission(user, 'bill:view') ||
        hasPermission(user, 'bill:manage') ||
        hasPermission(user, 'expense:view') ||
        hasPermission(user, 'expense:manage')
      );
    return true;
  });
  const activeKey = getActiveTabKey(location.pathname);
  const showBottomNav = !hideBottomNav && visibleTabs.length > 1;
  const contentClassName = [
    appShellStyles.appContent,
    showBottomNav && appShellStyles.withBottomNav,
    location.pathname === '/' && appShellStyles.dashboardContent,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={appShellStyles.appShell}>
      <main className={contentClassName}>
        <Outlet />
      </main>
      {showBottomNav && (
        <nav className={appShellStyles.bottomNav} aria-label="主导航">
          <TabBar activeKey={activeKey} onChange={(key) => void navigate(key)}>
            {visibleTabs.map((tab) => (
              <TabBar.Item
                key={tab.key}
                className={appShellStyles.bottomNavItem}
                icon={(active) => (
                  <span
                    className={`${appShellStyles.bottomNavIcon}${active ? ` ${appShellStyles.active}` : ''}`}
                  >
                    {tab.icon}
                  </span>
                )}
                title={(active) => (
                  <span
                    className={`${appShellStyles.bottomNavTitle}${active ? ` ${appShellStyles.active}` : ''}`}
                  >
                    {tab.title}
                  </span>
                )}
              />
            ))}
          </TabBar>
        </nav>
      )}
    </div>
  );
}
