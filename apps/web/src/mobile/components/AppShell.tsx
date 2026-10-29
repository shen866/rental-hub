import { TabBar } from 'antd-mobile';
import {
  AppOutline,
  BellOutline,
  BillOutline,
  UnorderedListOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useRentalData } from '../data/RentalDataContext';
import { buildRentalTasks } from '../features/tasks/taskModel';
import AppHeader from './AppHeader';
import { AppHeaderActionProvider } from './AppHeaderContext';

const tabs = [
  { path: '/apartments', label: '房间', icon: <UnorderedListOutline /> },
  { path: '/leases', label: '租约', icon: <BillOutline /> },
  { path: '/', label: '工作台', icon: <AppOutline /> },
  { path: '/tasks', label: '待办', icon: <BellOutline /> },
  { path: '/mine', label: '我的', icon: <UserOutline /> },
];

function activeTab(pathname: string) {
  if (pathname.startsWith('/apartments')) return '/apartments';
  if (pathname.startsWith('/leases') || pathname.startsWith('/bills'))
    return '/leases';
  if (
    pathname.startsWith('/tasks') ||
    pathname.startsWith('/meter-readings') ||
    pathname.startsWith('/checkouts')
  )
    return '/tasks';
  if (pathname === '/') return '/';
  if (
    pathname.startsWith('/mine') ||
    pathname.startsWith('/team') ||
    pathname.startsWith('/settings')
  )
    return '/mine';
  return '/';
}

export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { bills, leases, readings, checkouts } = useRentalData();
  const taskCount = buildRentalTasks({
    bills,
    leases,
    readings,
    checkouts,
  }).length;
  const active = activeTab(location.pathname);

  return (
    <div className="app-shell">
      <AppHeaderActionProvider>
        <AppHeader />
        <main className="app-content">
          <Outlet />
        </main>
      </AppHeaderActionProvider>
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
              badge={tab.path === '/tasks' ? taskCount || null : undefined}
            />
          ))}
        </TabBar>
      </nav>
    </div>
  );
}
