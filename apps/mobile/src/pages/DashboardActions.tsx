import { Badge, Card } from 'antd-mobile';
import {
  AppstoreOutline,
  BillOutline,
  CalendarOutline,
  FileOutline,
  HandPayCircleOutline,
  PayCircleOutline,
  SetOutline,
  TeamOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  useExpensesControllerList,
  useRemindersControllerList,
  useWorkOrdersControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';
import { canOpenReminder } from '../lib/reminders';
import dashboardActionsStyles from './DashboardActions.module.css';
import quickActionStyles from '../styles/quick-actions.module.css';
import sectionStyles from '../components/Section.module.css';

const shortcuts = [
  {
    title: '待收款',
    path: '/bills?status=UNPAID',
    icon: <PayCircleOutline />,
  },
  {
    title: '待付款',
    path: '/expenses?view=UNPAID',
    icon: <HandPayCircleOutline />,
  },
  { title: '抄水电', path: '/meter-readings', icon: <BillOutline /> },
  { title: '登记工单', path: '/work-orders', icon: <SetOutline /> },
  {
    title: '待退房',
    path: '/leases?status=PENDING_CHECKOUT',
    icon: <FileOutline />,
  },
  {
    title: '创建租约',
    path: '/rooms',
    icon: <AppstoreOutline />,
  },
  {
    title: '预订记录',
    path: '/bookings',
    icon: <CalendarOutline />,
    permissions: ['lease:view', 'lease:manage'],
  },
  {
    title: '租客档案',
    path: '/tenants',
    icon: <TeamOutline />,
    permissions: ['lease:view', 'lease:manage'],
  },
  {
    title: '房东档案',
    path: '/landlords',
    icon: <TeamOutline />,
    permissions: ['landlord:view', 'landlord:manage'],
  },
  {
    title: '投资测算',
    path: '/investments',
    icon: <UnorderedListOutline />,
    permissions: ['investment:view', 'investment:manage'],
  },
];

/** 快捷入口展示当前待办数量，不受经营月份筛选影响。 */
export default function DashboardActions({
  pendingCount,
}: {
  pendingCount?: number;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canPay =
    hasPermission(user, 'expense:view') &&
    hasPermission(user, 'expense:manage');
  const unpaidExpenses = useExpensesControllerList(
    { status: 'UNPAID', pageSize: 1 },
    { query: { enabled: canPay, select: ({ data }) => data.total } },
  );
  const remindersQuery = useRemindersControllerList({
    query: { enabled: hasPermission(user, 'reminder:view') },
  });
  const workOrders = useWorkOrdersControllerList(undefined, {
    query: { enabled: hasPermission(user, 'work_order:view') },
  });
  const reminders = (remindersQuery.data?.data ?? []).filter((item) =>
    canOpenReminder(item, user),
  );
  const counts: Record<string, number> = {
    待收款: pendingCount ?? 0,
    待付款: unpaidExpenses.data ?? 0,
    抄水电: reminders.filter((item) => item.type === 'METER_READING').length,
    待退房: reminders.filter((item) => item.type === 'CHECKOUT_PENDING').length,
    登记工单: (workOrders.data?.data ?? []).filter(
      (item) => item.status === 'REPORTED' || item.status === 'ASSIGNED',
    ).length,
  };
  const visibleShortcuts = shortcuts.filter((item) => {
    if (item.permissions)
      return item.permissions.some((permission) =>
        hasPermission(user, permission),
      );
    if (item.title === '待收款')
      return (
        hasPermission(user, 'bill:view') && hasPermission(user, 'bill:manage')
      );
    if (item.title === '待付款') return canPay;
    if (item.title === '创建租约')
      return (
        hasPermission(user, 'lease:manage') && hasPermission(user, 'room:view')
      );
    if (item.title === '抄水电')
      return (
        hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view')
      );
    if (item.title === '登记工单')
      return (
        hasPermission(user, 'work_order:manage') &&
        hasPermission(user, 'room:view')
      );
    if (item.title === '待退房')
      return (
        hasPermission(user, 'lease:manage') && hasPermission(user, 'lease:view')
      );
    return true;
  });
  if (!visibleShortcuts.length) return null;
  return (
    <Card className={dashboardActionsStyles.dashboardActions}>
      <div
        className={`${sectionStyles.sectionHeading} ${dashboardActionsStyles.sectionHeading}`}
      >
        <h2>现在开始</h2>
      </div>
      <div className={quickActionStyles.quickGrid}>
        {visibleShortcuts.map((item) => (
          <button
            className={quickActionStyles.quickEntry}
            key={item.title}
            aria-label={`${item.title}${counts[item.title] ? `，${counts[item.title]} 项待办` : ''}`}
            onClick={() => void navigate(item.path)}
          >
            <Badge content={counts[item.title] || null}>
              <span className={quickActionStyles.quickIcon}>{item.icon}</span>
            </Badge>
            <span>{item.title}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}
