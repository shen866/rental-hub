import {
  AppOutline,
  BillOutline,
  FileOutline,
  UserOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { availablePages, moduleLabels } from '../lib/navigation';
import appShellStyles from './AppShell.module.css';

const businessTabs = [
  { module: 'property', icon: <UnorderedListOutline /> },
  { module: 'rental', icon: <FileOutline /> },
  { module: 'billing', icon: <BillOutline /> },
] as const;

const parentPath: Record<string, string> = {
  'meter-readings': '/',
  'work-orders': '/',
  expenses: '/',
  payments: '/more',
  bookings: '/',
  checkouts: '/',
  rooms: '/apartments',
  'master-leases': '/apartments',
  deposits: '/more',
  settings: '/more',
  imports: '/more',
  'apartment-operations': '/',
};

/** 按权限生成同一组主导航，详情页仅在宽屏保留导航。 */
export default function AppShell({
  hideBottomNav = false,
}: {
  hideBottomNav?: boolean;
}) {
  const location = useLocation();
  const { user } = useAuth();
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const sectionPath = pathname.split('/')[1];
  const currentPage = parentPath[sectionPath] ?? `/${sectionPath}`;
  const visibleTabs = [
    {
      key: '/',
      title: moduleLabels.dashboard,
      icon: <AppOutline />,
      active: currentPage === '/',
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
              active: pages.some(({ path }) => path === currentPage),
            },
          ]
        : [];
    }),
    {
      key: '/more',
      title: moduleLabels.profile,
      icon: <UserOutline />,
      active: currentPage === '/more',
    },
  ];
  const activeIndex = visibleTabs.findIndex((tab) => tab.active);
  const showBottomNav = !hideBottomNav;
  const contentClassName = [
    appShellStyles.appContent,
    showBottomNav && appShellStyles.withBottomNav,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={appShellStyles.appShell}>
      <nav
        className={`${appShellStyles.navigation} ${hideBottomNav ? appShellStyles.detailNavigation : ''}`}
        aria-label="主导航"
      >
        <Link className={appShellStyles.wordmark} to="/">
          Rental Hub
        </Link>
        {activeIndex >= 0 && (
          <span
            aria-hidden="true"
            className={appShellStyles.activeIndicator}
            style={{
              width: `calc((100% - 2 * var(--nav-padding)) / ${visibleTabs.length})`,
              transform: `translateX(${activeIndex * 100}%)`,
            }}
          />
        )}
        {visibleTabs.map(({ key, active, title, icon }) => (
          <Link
            className={appShellStyles.navLink}
            key={key}
            to={key}
            aria-current={active ? 'location' : undefined}
          >
            <span className={appShellStyles.navIcon} aria-hidden="true">
              {icon}
            </span>
            {title}
          </Link>
        ))}
      </nav>
      <main className={contentClassName}>
        <Outlet />
      </main>
    </div>
  );
}
