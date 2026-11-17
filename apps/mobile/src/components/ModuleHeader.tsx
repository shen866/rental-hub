import { useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useScrolledPastHeader } from '../hooks/useScrolledPastHeader';
import { hasPermission } from '../lib/permissions';
import PageHeader from './PageHeader';
import moduleHeaderStyles from './ModuleHeader.module.css';

const modules = {
  rental: [
    { path: '/leases', label: '租约' },
    { path: '/checkouts', label: '退房结算' },
    { path: '/meter-readings', label: '抄表任务' },
    { path: '/work-orders', label: '工单' },
    { path: '/renovations', label: '装修维护' },
  ],
  finance: [
    { path: '/bills', label: '应收账单' },
    { path: '/expenses', label: '应付支出' },
    { path: '/payments', label: '收支流水' },
  ],
};

function canOpenModule(
  permission: string,
  user: Parameters<typeof hasPermission>[0],
) {
  if (permission === 'work_order:view') {
    return (
      hasPermission(user, 'work_order:view') ||
      (hasPermission(user, 'work_order:manage') &&
        hasPermission(user, 'room:view'))
    );
  }
  if (permission === 'renovations:view') {
    return (
      hasPermission(user, 'work_order:view') ||
      (hasPermission(user, 'work_order:manage') &&
        hasPermission(user, 'apartment:view') &&
        hasPermission(user, 'room:view'))
    );
  }
  if (permission === 'checkouts:view') {
    return (
      hasPermission(user, 'lease:view') ||
      hasPermission(user, 'master_lease:view')
    );
  }
  if (permission === 'meter_readings:view') {
    return (
      hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view')
    );
  }
  if (permission === 'payments:view') {
    return (
      hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view')
    );
  }
  const [resource] = permission.split(':');
  if (resource === 'lease') {
    return (
      hasPermission(user, 'lease:view') ||
      (hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view'))
    );
  }
  return (
    hasPermission(user, `${resource}:view`) ||
    hasPermission(user, `${resource}:manage`)
  );
}

const moduleLabels = {
  rental: '租务',
  finance: '账务',
};

const modulePermissions: Record<
  keyof typeof modules,
  Record<string, string>
> = {
  rental: {
    '/leases': 'lease:view',
    '/checkouts': 'checkouts:view',
    '/meter-readings': 'meter_readings:view',
    '/work-orders': 'work_order:view',
    '/renovations': 'renovations:view',
  },
  finance: {
    '/bills': 'bill:view',
    '/expenses': 'expense:view',
    '/payments': 'payments:view',
  },
};

/** 业务页签随内容滚动，离开标题栏下方后在标题栏显示当前页签。 */
export default function ModuleHeader({
  module,
}: {
  module: keyof typeof modules;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const navAboveHeader = useScrolledPastHeader(headerRef, navRef);
  const links = modules[module].filter((item) =>
    canOpenModule(modulePermissions[module][item.path], user),
  );
  const active = links.find(
    ({ path }) =>
      location.pathname === path || location.pathname.startsWith(`${path}/`),
  );

  return (
    <>
      <PageHeader
        ref={headerRef}
        withModuleNav
        title={moduleLabels[module]}
        center={
          active && (
            <span
              className={moduleHeaderStyles.moduleHeaderCurrent}
              data-visible={navAboveHeader}
              aria-hidden={!navAboveHeader}
            >
              {active.label}
            </span>
          )
        }
      />
      <nav
        ref={navRef}
        className={moduleHeaderStyles.moduleNav}
        aria-label={`${moduleLabels[module]}业务导航`}
      >
        {links.map((item) => (
          <button
            className={`${moduleHeaderStyles.moduleNavItem}${item === active ? ` ${moduleHeaderStyles.active}` : ''}`}
            key={item.path}
            aria-current={item === active ? 'page' : undefined}
            onClick={() => void navigate(item.path)}
          >
            {item.label}
          </button>
        ))}
      </nav>
    </>
  );
}
