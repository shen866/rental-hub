import { Badge } from 'antd-mobile';
import {
  AppOutline,
  BillOutline,
  UnorderedListOutline,
  UserOutline,
} from 'antd-mobile-icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useRentalData } from '../data/RentalDataContext';

const tabs = [
  { path: '/', label: '工作台', icon: <AppOutline /> },
  { path: '/apartments', label: '房源', icon: <UnorderedListOutline /> },
  { path: '/leases', label: '租约', icon: <BillOutline /> },
  { path: '/bills', label: '账单', icon: <span className="nav-yen">¥</span> },
  { path: '/mine', label: '我的', icon: <UserOutline /> },
];

function activeTab(pathname: string) {
  if (pathname.startsWith('/apartments')) return '/apartments';
  if (pathname.startsWith('/leases')) return '/leases';
  if (pathname.startsWith('/bills')) return '/bills';
  if (pathname === '/') return '/';
  return '/mine';
}

/** 五栏移动底栏与桌面侧边栏共用同一路由配置。 */
export default function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { overdue } = useRentalData();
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
        {tabs.map((tab) => (
          <button
            key={tab.path}
            type="button"
            className={active === tab.path ? 'active' : ''}
            onClick={() => void navigate(tab.path)}
          >
            {tab.path === '/bills' ? (
              <Badge content={overdue.data?.data.totalCount || null}>
                {tab.icon}
              </Badge>
            ) : (
              tab.icon
            )}
            <span>{tab.label}</span>
          </button>
        ))}
        <div className="desktop-nav-footer">
          <strong>寓序资产管理</strong>
          <span>移动端优先 · 全端业务协同</span>
        </div>
      </nav>
    </div>
  );
}
