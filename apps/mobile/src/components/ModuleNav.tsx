import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const modules = {
  property: [
    { path: '/apartments', label: '公寓与房间' },
    { path: '/master-leases', label: '拿房合同' },
  ],
  rental: [
    { path: '/leases', label: '租约' },
    { path: '/checkouts', label: '退房结算' },
    { path: '/meter-readings', label: '抄表' },
    { path: '/work-orders', label: '维修工单' },
  ],
  finance: [
    { path: '/bills', label: '应收账单' },
    { path: '/expenses', label: '应付支出' },
    { path: '/deposits', label: '押金' },
    { path: '/payments', label: '收支流水' },
  ],
};

function canOpenModule(
  permission: string,
  user: Parameters<typeof hasPermission>[0],
) {
  if (permission === 'master_lease:view') {
    return (
      hasPermission(user, 'master_lease:view') ||
      (hasPermission(user, 'master_lease:manage') &&
        hasPermission(user, 'apartment:view') &&
        hasPermission(user, 'landlord:view'))
    );
  }
  if (permission === 'work_order:view') {
    return (
      hasPermission(user, 'work_order:view') ||
      (hasPermission(user, 'work_order:manage') &&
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
  if (permission === 'deposits:view') {
    return (
      hasPermission(user, 'deposit:view') ||
      hasPermission(user, 'master_lease:view')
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
  property: '房源',
  rental: '租务',
  finance: '账务',
};

const modulePermissions: Record<
  keyof typeof modules,
  Record<string, string>
> = {
  property: {
    '/apartments': 'apartment:view',
    '/master-leases': 'master_lease:view',
  },
  rental: {
    '/leases': 'lease:view',
    '/checkouts': 'checkouts:view',
    '/meter-readings': 'meter_readings:view',
    '/work-orders': 'work_order:view',
  },
  finance: {
    '/bills': 'bill:view',
    '/expenses': 'expense:view',
    '/deposits': 'deposits:view',
    '/payments': 'payments:view',
  },
};

/** Keeps related tasks one tap apart while preserving each workflow's route. */
export default function ModuleNav({
  module,
}: {
  module: keyof typeof modules;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const links = modules[module].filter((item) =>
    canOpenModule(modulePermissions[module][item.path], user),
  );

  return (
    <nav className="module-nav" aria-label={`${moduleLabels[module]}业务导航`}>
      {links.map((item) => {
        const active =
          location.pathname === item.path ||
          location.pathname.startsWith(`${item.path}/`);
        return (
          <button
            className={`module-nav-item${active ? ' is-active' : ''}`}
            key={item.path}
            aria-current={active ? 'page' : undefined}
            onClick={() => void navigate(item.path)}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
