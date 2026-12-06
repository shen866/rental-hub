import {
  AppOutline,
  BillOutline,
  FileOutline,
  UserOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { availablePages, moduleLabels } from '../../lib/navigation';
import styles from './ManagementShell.module.css';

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

/**
 * 承接受保护的业务路由，按当前账号权限显示桌面侧栏和移动端底部导航。
 * 无需底部导航的子路由组使用 hideBottomNav。同一路径上的查询参数变化保留当前页面实例。
 */
export default function ManagementShell({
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
    styles.contained,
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
