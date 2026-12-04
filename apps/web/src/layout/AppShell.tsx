import {
  AppOutline,
  BillOutline,
  FileOutline,
  UserOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { availablePages, moduleLabels } from '../lib/navigation';
import styles from './AppShell.module.css';

const businessTabs = [
  { module: 'billing', icon: <BillOutline /> },
  { module: 'property', icon: <UnorderedListOutline /> },
  { module: 'rental', icon: <FileOutline /> },
] as const;

const parentPath: Record<string, string> = {
  'meter-readings': '/dashboard',
  'work-orders': '/dashboard',
  expenses: '/dashboard',
  payments: '/more',
  bookings: '/dashboard',
  checkouts: '/dashboard',
  rooms: '/apartments',
  'master-leases': '/apartments',
  deposits: '/more',
  settings: '/more',
  imports: '/more',
  'apartment-operations': '/dashboard',
};

/** 按权限生成同一组主导航，详情页仅在宽屏保留导航。 */
export default function AppShell({
  hideBottomNav = false,
}: {
  hideBottomNav?: boolean;
}) {
  const location = useLocation();
  const { user } = useAuth();
  const organization =
    useSetupControllerGetStatus().data?.data.organizationName;
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const sectionPath = pathname.split('/')[1];
  const currentPage = parentPath[sectionPath] ?? `/${sectionPath}`;
  const visibleTabs = [
    {
      key: '/dashboard',
      title: moduleLabels.dashboard,
      icon: <AppOutline />,
      active: currentPage === '/dashboard',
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
  const showBottomNav = !hideBottomNav;
  const contentClassName = [
    styles.content,
    pathname !== '/leases' && styles.contained,
    showBottomNav && styles.withBottomNav,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={styles.shell}>
      <nav
        className={
          showBottomNav
            ? styles.navigation
            : `${styles.navigation} max-lg:hidden`
        }
        aria-label="主导航"
      >
        <Link className={styles.brand} to="/dashboard">
          {organization || 'Rental Hub'}
        </Link>
        {visibleTabs.map(({ key, active, title, icon }) => (
          <Link
            className={styles.navLink}
            key={key}
            to={key}
            aria-current={active ? 'location' : undefined}
          >
            <span className={styles.navIcon} aria-hidden="true">
              {icon}
            </span>
            {title}
          </Link>
        ))}
      </nav>
      <main className={contentClassName}>
        {/* 路径标识页面实例，同一路径上的 query 变化保留本地状态。 */}
        <Outlet key={pathname} />
      </main>
    </div>
  );
}
