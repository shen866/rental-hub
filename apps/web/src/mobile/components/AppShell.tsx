import { TabBar } from 'antd-mobile';
import {
  AppOutline,
  BillOutline,
  CalendarOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import AppHeader from './AppHeader';
import { AppHeaderActionProvider } from './AppHeaderContext';

const tabs = [
  { path: '/', label: '工作台', icon: <AppOutline /> },
  { path: '/apartments', label: '公寓', icon: <BillOutline /> },
  { path: '/bills', label: '账单', icon: <CalendarOutline /> },
  { path: '/mine', label: '我的', icon: <UserOutline /> },
];

function activeTab(pathname: string) {
  if (pathname === '/') return '/';
  if (pathname.startsWith('/apartments')) return '/apartments';
  if (pathname.startsWith('/bills')) return '/bills';
  if (
    ['/mine', '/team', '/settings', '/finance', '/investments'].some((path) =>
      pathname.startsWith(path),
    )
  )
    return '/mine';
  return '';
}

/** 四栏主导航与全局页头；待办及签约等二级流程不占用主导航。 */
export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const active = activeTab(location.pathname);

  return (
    <div className="app-shell">
      <AppHeaderActionProvider>
        <AppHeader />
        <main className="app-content">
          <Outlet />
        </main>
      </AppHeaderActionProvider>
      {['/', '/apartments', '/leases', '/bills', '/mine'].includes(
        location.pathname,
      ) && (
        <nav className="main-nav" aria-label="主导航">
          <TabBar
            className="main-tabbar"
            activeKey={active}
            onChange={(key) => void navigate(key)}
            safeArea
          >
            {tabs.map((tab) => (
              <TabBar.Item
                key={tab.path}
                title={tab.label}
                icon={<span className="main-tabbar-icon">{tab.icon}</span>}
              />
            ))}
          </TabBar>
        </nav>
      )}
    </div>
  );
}
