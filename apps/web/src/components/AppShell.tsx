import { Badge, Button, TabBar } from 'antd-mobile';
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
      <main className="app-content">
        <Outlet />
      </main>
      <nav className="main-nav" aria-label="主导航">
        <div className="desktop-brand">
          <span>YUXU</span>
          <strong>寓序</strong>
          <small>租赁运营系统</small>
        </div>
        <div className="desktop-nav-caption">工作空间</div>
        <div className="desktop-tabs">
          {tabs.map((tab) => (
            <Button
              key={tab.path}
              fill="none"
              className={active === tab.path ? 'active' : ''}
              onClick={() => void navigate(tab.path)}
            >
              {tab.path === '/tasks' ? (
                <Badge content={taskCount || null}>{tab.icon}</Badge>
              ) : (
                tab.icon
              )}
              <span>{tab.label}</span>
            </Button>
          ))}
        </div>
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
              icon={
                tab.path === '/tasks' ? (
                  <Badge content={taskCount || null}>{tab.icon}</Badge>
                ) : (
                  tab.icon
                )
              }
            />
          ))}
        </TabBar>
        <div className="desktop-nav-footer">
          <strong>寓序资产管理</strong>
          <span>移动端优先 · 全端业务协同</span>
        </div>
      </nav>
    </div>
  );
}
