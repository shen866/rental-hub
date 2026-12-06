import { Card } from 'antd-mobile';
import {
  BillOutline,
  CalendarOutline,
  CheckCircleOutline,
  HandPayCircleOutline,
  PayCircleOutline,
  RightOutline,
  SetOutline,
} from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import {
  useBillsControllerPendingByLease,
  useBookingsControllerList,
  useExpensesControllerList,
  useMeterReadingsControllerListTasks,
  useRemindersControllerList,
  useWorkOrdersControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { formatMoney } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import { DEFAULT_READING_TASK_QUERY } from '../meter-readings/reading-task-query';

/** 按业务权限展示当前待办统计，每项打开对应业务列表。 */
export default function DashboardReminders() {
  const { user } = useAuth();
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewLeases = hasPermission(user, 'lease:view');
  const canViewBookings = canViewLeases || hasPermission(user, 'lease:manage');

  const canViewExpenses = hasPermission(user, 'expense:view');

  const canViewWorkOrders = hasPermission(user, 'work_order:view');
  const workOrders = useWorkOrdersControllerList(
    { scope: 'OPEN', pageSize: 1 },
    { query: { enabled: canViewWorkOrders, select: ({ data }) => data.total } },
  );
  const unpaidExpenses = useExpensesControllerList(
    { view: 'TODO', pageSize: 1 },
    { query: { enabled: canViewExpenses, select: ({ data }) => data.total } },
  );
  const receivables = useBillsControllerPendingByLease({
    query: {
      enabled: canViewBills,
      select: ({ data }) => ({
        leaseCount: data.length,
        amount:
          data.reduce(
            (cents, lease) => cents + Math.round(lease.pending * 100),
            0,
          ) / 100,
      }),
    },
  });
  const readings = useMeterReadingsControllerListTasks(
    DEFAULT_READING_TASK_QUERY,
    {
      query: {
        enabled: canViewBills,
        select: ({ data }) =>
          new Set(data.items.map((task) => task.roomId)).size,
      },
    },
  );
  const checkouts = useRemindersControllerList({
    query: {
      enabled: canViewLeases,
      select: ({ data }) =>
        data.filter((item) => item.type === 'CHECKOUT_PENDING').length,
    },
  });
  const bookings = useBookingsControllerList(
    { status: 'OPEN', pageSize: 1 },
    {
      query: {
        enabled: canViewBookings,
        refetchInterval: 60_000,
        select: ({ data }) => data.total,
      },
    },
  );

  const workOrderCount = workOrders.data ?? 0;
  const unsettledLeaseCount = receivables.data?.leaseCount ?? 0;
  const unpaidExpenseCount = unpaidExpenses.data ?? 0;
  const readingRoomCount = readings.data ?? 0;
  const pendingCheckoutCount = checkouts.data ?? 0;
  const openBookingCount = bookings.data ?? 0;

  const pendingRows = [
    {
      visible: canViewWorkOrders,
      title: '工单处理',
      icon: <SetOutline />,
      hasPending: workOrders.isSuccess && workOrderCount > 0,
      detail: `${workOrderCount} 项未完成`,
      path: '/work-orders?scope=OPEN',
      query: workOrders,
    },
    {
      visible: canViewBills,
      title: '账单收款',
      icon: <PayCircleOutline />,
      hasPending: receivables.isSuccess && unsettledLeaseCount > 0,
      detail: `待收 ${formatMoney(receivables.data?.amount)}`,
      path: '/bills',
      query: receivables,
    },
    {
      visible: canViewExpenses,
      title: '应付支出',
      icon: <HandPayCircleOutline />,
      hasPending: unpaidExpenses.isSuccess && unpaidExpenseCount > 0,
      detail: `${unpaidExpenseCount} 笔待付款`,
      path: '/expenses?view=TODO',
      query: unpaidExpenses,
    },
    {
      visible: canViewBills,
      title: '水电抄表',
      icon: <BillOutline />,
      hasPending: readings.isSuccess && readingRoomCount > 0,
      detail: `${readingRoomCount} 间房待抄表`,
      path: '/meter-readings',
      query: readings,
    },
    {
      visible: canViewLeases,
      title: '退房结算',
      icon: <CheckCircleOutline />,
      hasPending: checkouts.isSuccess && pendingCheckoutCount > 0,
      detail: `${pendingCheckoutCount} 项待结算`,
      path: '/checkouts?view=CHECKOUT_PENDING',
      query: checkouts,
    },
    {
      visible: canViewBookings,
      title: '意向签约',
      icon: <CalendarOutline />,
      hasPending: bookings.isSuccess && openBookingCount > 0,
      detail: `${openBookingCount} 笔已预订待签约`,
      path: '/bookings?status=OPEN',
      query: bookings,
    },
  ]
    .filter((row) => row.visible)
    .sort((a, b) => Number(b.hasPending) - Number(a.hasPending));

  if (!pendingRows.length) return null;
  return (
    <section aria-labelledby="reminders-heading">
      <h2 id="reminders-heading" className="section-heading">
        待办事务统计
      </h2>
      <Card
        className="[--adm-card-body-padding-block:0] [--adm-card-padding-inline:var(--space-16)] py-1 card-frame"
        bodyClassName="grid [grid-auto-rows:1fr]"
      >
        {pendingRows.map(({ title, detail, path, query, icon, hasPending }) => (
          <Link
            key={path}
            to={path}
            className="scope-dashboard-reminders-row grid grid-cols-[32px_minmax(0,1fr)] items-center gap-3 text-ink
                no-underline active:[background:var(--adm-color-fill-content)]"
          >
            <span
              aria-hidden="true"
              className={`grid place-items-center h-8 rounded-[8px] text-[18px] ${hasPending ? 'bg-surface-warning text-status-warning' : 'bg-page text-muted'}`}
            >
              {icon}
            </span>
            <span
              className="grid self-stretch grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_auto] items-center gap-2 min-h-11
                [.scope-dashboard-reminders-row+.scope-dashboard-reminders-row_&]:[border-top:1px_solid_var(--line)]"
            >
              <strong className="whitespace-nowrap">{title}</strong>
              <span
                aria-live="polite"
                className="truncate text-end text-muted tabular-nums"
              >
                {query.isPending && '统计加载中'}
                {query.isError && '统计暂不可用'}
                {query.isSuccess && detail}
              </span>
              <RightOutline
                aria-hidden="true"
                className="text-muted text-[12px]"
              />
            </span>
          </Link>
        ))}
      </Card>
    </section>
  );
}
