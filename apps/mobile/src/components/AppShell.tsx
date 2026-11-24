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
import { availablePages, moduleLabels } from '../lib/navigation';
import appShellStyles from './AppShell.module.css';

const businessTabs = [
  { module: 'property', icon: <UnorderedListOutline /> },
  { module: 'rental', icon: <FileOutline /> },
  { module: 'finance', icon: <BillOutline /> },
] as const;

/** 主应用框架，根据路由布局显示底部主导航。 */
export default function AppShell({
  hideBottomNav = false,
}: {
  hideBottomNav?: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const visibleTabs = [
    {
      key: '/',
      title: '工作台',
      icon: <AppOutline />,
      active: pathname === '/',
    },
    ...businessTabs.flatMap(({ module, icon }) => {
      const pages = availablePages(module, user);
      const [first] = pages;
      return first
        ? [
            {
              key: first.path,
              title: moduleLabels[module],
              icon,
              active: pages.some(({ path }) => path === pathname),
            },
          ]
        : [];
    }),
    {
      key: '/more',
      title: '我的',
      icon: <UserOutline />,
      active: pathname === '/more',
    },
  ];
  const activeKey = visibleTabs.find((tab) => tab.active)?.key ?? null;
  const showBottomNav = !hideBottomNav;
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
