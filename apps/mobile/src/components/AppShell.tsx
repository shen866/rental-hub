import { TabBar } from 'antd-mobile';
import {
  AppOutline,
  BillOutline,
  FileOutline,
  MoreOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { PageHeaderProvider } from './AppHeader';
import ModuleNav from './ModuleNav';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const tabs = [
  { key: '/', title: '工作台', icon: <AppOutline /> },
  { key: '/apartments', title: '房源', icon: <UnorderedListOutline /> },
  { key: '/leases', title: '租务', icon: <FileOutline /> },
  { key: '/bills', title: '账务', icon: <BillOutline /> },
  { key: '/more', title: '更多', icon: <MoreOutline /> },
];

function getActiveTabKey(pathname: string) {
  if (pathname === '/' || pathname.startsWith('/reminders')) return '/';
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
    pathname.startsWith('/deposits') ||
    pathname.startsWith('/payments')
  )
    return '/bills';
  return '/more';
}

/** 主应用框架：统一 Header、业务内容和五个主导航入口。 */
export default function AppShell() {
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
        hasPermission(user, 'expense:manage') ||
        hasPermission(user, 'deposit:view') ||
        hasPermission(user, 'deposit:manage') ||
        hasPermission(user, 'master_lease:view')
      );
    return true;
  });
  const activeKey = getActiveTabKey(location.pathname);
  const showBottomNav =
    visibleTabs.length > 1 &&
    location.pathname !== '/settings' &&
    !location.pathname.startsWith('/settings/');

  return (
    <PageHeaderProvider>
      <div className="app-shell">
        <main
          className={`app-content${showBottomNav ? ' with-bottom-nav' : ''}`}
        >
          {activeKey === '/apartments' && <ModuleNav module="property" />}
          {activeKey === '/leases' && <ModuleNav module="rental" />}
          {activeKey === '/bills' && <ModuleNav module="finance" />}
          <Outlet />
        </main>
        {showBottomNav && (
          <nav className="bottom-nav" aria-label="主导航">
            <TabBar
              className="bottom-nav-tabs"
              activeKey={activeKey}
              onChange={(key) => void navigate(key)}
            >
              {visibleTabs.map((tab) => (
                <TabBar.Item
                  key={tab.key}
                  className="bottom-nav-item"
                  icon={(active) => (
                    <span
                      className={`bottom-nav-icon${active ? ' is-active' : ''}`}
                    >
                      {tab.icon}
                    </span>
                  )}
                  title={(active) => (
                    <span
                      className={`bottom-nav-title${active ? ' is-active' : ''}`}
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
    </PageHeaderProvider>
  );
}
