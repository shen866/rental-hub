import {
  DownOutline,
  AppOutline,
  BillOutline,
  FileOutline,
  UserOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import { Outlet, useLocation } from 'react-router-dom';
import { Dialog } from 'antd-mobile';
import useApartmentMenu from '../../pages/settings/useApartmentMenu';
import { apartmentPath, BusinessLink } from '../../lib/businessRoutes';
import { useSetupControllerGetStatus } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import { availablePages, moduleLabels } from '../../lib/navigation';
import { PageIdentity } from '../PageIdentity';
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
  property: '/apartments',
  contracts: '/apartments',
  manage: '/more',
  overview: '/more',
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
  const { busy, switchApartment } = useApartmentSwitch();
  const location = useLocation();
  const { user, apartment } = useAuth();
  const organizationName =
    useSetupControllerGetStatus().data?.data.organizationName;
  const pathname = location.pathname.replace(/\/+$/, '') || '/';
  const segments = pathname.split('/').slice(apartment ? 3 : 1);
  const [group, child] = segments;
  const sectionPath =
    group === 'finance' || group === 'operations' ? child : group;
  const currentPage = parentPath[sectionPath] ?? `/${sectionPath}`;
  const desktop = useDesktopLayout();
  const groups = useApartmentMenu();
  const selectedTask =
    apartment &&
    groups
      .flatMap(({ items }) => items)
      .find(({ path }) => {
        const target = apartmentPath(path, apartment.apartmentId);
        return pathname === target || pathname.startsWith(target + '/');
      });
  const visibleTabs = [
    {
      key: '/dashboard',
      title: moduleLabels.dashboard,
      icon: <AppOutline />,
      active: currentPage === '/dashboard',
    },
    ...businessTabs.flatMap(({ module, icon }) => {
      const pages =
        apartment && module === 'property'
          ? hasPermission(user, 'room:view')
            ? [{ path: '/apartments' }]
            : []
          : availablePages(module, user);
      const [first] = pages;
      return first
        ? [
            {
              key: first.path,
              title:
                apartment && module === 'property'
                  ? '房间'
                  : moduleLabels[module],
              icon,
              active: pages.some(({ path }) => path === currentPage),
            },
          ]
        : [];
    }),
    {
      key: '/more',
      title: apartment ? '管理' : moduleLabels.profile,
      icon: <UserOutline />,
      active: currentPage === '/more',
    },
  ];
  const identity = apartment
    ? [apartment.name, apartment.address].filter(Boolean).join(' · ')
    : '';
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
        {apartment ? (
          <button
            type="button"
            className={styles.brand + ' break-all text-left'}
            disabled={busy}
            onClick={() => void switchApartment()}
            aria-label="切换公寓"
          >
            <span className="flex items-center gap-1" title={identity}>
              <span className="line-clamp-2 min-w-0">{apartment.name}</span>
              <DownOutline className="shrink-0" aria-hidden="true" />
            </span>
            <span
              className="mt-1 line-clamp-2 text-ui-meta text-muted font-normal"
              title={identity}
            >
              {apartment.address} · {apartment.role}
            </span>
          </button>
        ) : (
          <BusinessLink className={styles.brand} to="/dashboard">
            {organizationName || 'Rental Hub'}
          </BusinessLink>
        )}
        {visibleTabs.map(({ key, active, title, icon }) => (
          <BusinessLink
            className={styles.navLink}
            key={key}
            to={key}
            aria-current={
              (!desktop || !selectedTask) && active ? 'location' : undefined
            }
          >
            <span className={styles.navIcon} aria-hidden="true">
              {icon}
            </span>
            {title}
          </BusinessLink>
        ))}
        {desktop &&
          groups.map(({ title, items }) => (
            <section key={title}>
              <h2 className="mx-3 mt-4 mb-1 text-ui-meta text-muted font-medium">
                {title}
              </h2>
              {items.map((item) => (
                <BusinessLink
                  key={item.path}
                  to={item.path}
                  aria-current={item === selectedTask ? 'location' : undefined}
                  className={styles.navLink}
                >
                  <span className={styles.navIcon} aria-hidden="true">
                    <item.icon />
                  </span>
                  {item.label}
                </BusinessLink>
              ))}
            </section>
          ))}
      </nav>
      <main className={contentClassName}>
        {/* 路径标识页面实例，同一路径上的 query 变化保留本地状态。 */}
        <PageIdentity.Provider
          value={
            apartment
              ? {
                  inspect: () =>
                    void Dialog.alert({
                      title: '当前公寓',
                      content: (
                        <div className="text-left break-all">
                          <strong>{apartment.name}</strong>
                          <p className="mt-2 text-muted">{apartment.address}</p>
                          <p className="mt-3">
                            {user?.username} · {apartment.role}
                          </p>
                        </div>
                      ),
                      confirmText: '知道了',
                    }),
                  label: (
                    <span className="flex min-w-0 items-center justify-center gap-1">
                      <span className="truncate">{apartment.name}</span>
                      {apartment.address && (
                        <span className="shrink-0 max-w-[45%] truncate">
                          · {apartment.address}
                        </span>
                      )}
                    </span>
                  ),
                  action: group !== 'manage' && (
                    <button
                      type="button"
                      disabled={busy}
                      className="flex min-w-0 max-w-full items-center gap-1 text-ui-meta text-muted lg:hidden border-0 bg-transparent text-left p-0 active:text-primary"
                      aria-label={'切换公寓 · ' + identity}
                      onClick={() => void switchApartment()}
                    >
                      <span className="min-w-0 truncate">{apartment.name}</span>
                      {apartment.address && (
                        <span className="max-w-[44%] shrink-0 truncate">
                          · {apartment.address}
                        </span>
                      )}
                      <DownOutline className="shrink-0" aria-hidden="true" />
                    </button>
                  ),
                }
              : undefined
          }
        >
          <Outlet key={pathname} />
        </PageIdentity.Provider>
      </main>
    </div>
  );
}
