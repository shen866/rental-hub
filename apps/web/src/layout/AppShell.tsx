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
    'mx-auto pt-[calc(env(safe-area-inset-top,0px)_+_var(--page-header-block-padding))] lg:col-start-2 lg:row-start-1 lg:w-full lg:min-w-0',
    pathname === '/leases'
      ? ''
      : 'max-w-(--mobile-page-width) lg:max-w-(--content-width) pl-[calc(var(--page-gutter)_+_env(safe-area-inset-left,0px))] pr-[calc(var(--page-gutter)_+_env(safe-area-inset-right,0px))]',
    showBottomNav
      ? 'pb-[calc(var(--nav-total-height)_+_var(--space-24))] lg:pb-6'
      : 'pb-[calc(env(safe-area-inset-bottom,0px)_+_var(--space-24))]',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className="mx-auto min-h-dvh bg-page [--nav-total-height:calc(60px_+_env(safe-area-inset-bottom,0px))]
        [--mobile-page-width:480px] md:[--mobile-page-width:820px]
        lg:[--sidebar-width:clamp(176px,16vw,240px)] lg:[--content-width:1200px] lg:grid lg:[align-items:start]
        lg:grid-cols-[var(--sidebar-width)_minmax(0,1fr)_0px]
        lg:[body:has([data-detail-panel])_&]:grid-cols-[var(--sidebar-width)_minmax(0,1fr)_var(--detail-panel-width)]
        lg:motion-safe:[transition:grid-template-columns_300ms_ease-out]"
    >
      <nav
        className={`${showBottomNav ? 'flex' : 'hidden'} fixed inset-x-0 bottom-0 z-30 h-(--nav-total-height) justify-around bg-surface
          max-lg:[border-top:1px_solid_var(--line)]
          pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]
          lg:sticky lg:inset-x-auto lg:top-0 lg:bottom-auto lg:col-start-1 lg:row-start-1 lg:flex lg:h-dvh lg:w-full
          lg:flex-col lg:items-stretch lg:justify-start lg:gap-1 lg:overflow-y-auto lg:[overflow-wrap:anywhere]
          lg:[border-right:1px_solid_var(--line)] lg:px-4 lg:py-6`}
        aria-label="主导航"
      >
        <Link
          className="hidden lg:mx-3 lg:mb-6 lg:block lg:text-ui-title lg:font-bold lg:text-ink lg:no-underline"
          to="/dashboard"
        >
          {organization || 'Rental Hub'}
        </Link>
        {visibleTabs.map(({ key, active, title, icon }) => (
          <Link
            className="relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center
              rounded-[inherit] text-[0.625rem] text-muted no-underline active:bg-surface-info
              aria-[current=location]:font-semibold aria-[current=location]:text-status-processing
              lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:rounded-[14px] lg:px-3 lg:py-1 lg:text-ui-body
              lg:aria-[current=location]:bg-surface-info lg:[&:not([aria-current]):hover]:bg-page"
            key={key}
            to={key}
            aria-current={active ? 'location' : undefined}
          >
            <span
              className="grid h-[26px] w-[42px] place-items-center text-[1.375rem] lg:w-6"
              aria-hidden="true"
            >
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
