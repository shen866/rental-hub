import { useState } from 'react';
import { Button } from 'antd-mobile';
import {
  BillOutline,
  ClockCircleOutline,
  CalendarOutline,
  CheckCircleOutline,
  HandPayCircleOutline,
  PayCircleOutline,
  RightOutline,
  SetOutline,
} from 'antd-mobile-icons';
import { BusinessLink } from '../../lib/businessRoutes';
import {
  useBillsControllerPendingByLease,
  useDashboardControllerSummary,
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

import styles from './Dashboard.module.css';

/** 按业务权限展示当前待办统计，每项打开对应业务列表。 */
export default function DashboardReminders() {
  const [expanded, setExpanded] = useState(false);
  const { user, apartment } = useAuth();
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
      enabled: !apartment && canViewBills,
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
  const summary = useDashboardControllerSummary(
    {},
    {
      query: {
        enabled: !!apartment && canViewBills,
        select: ({ data }) =>
          data.statements?.find((item) => item.view === 'COLLECTIBLE'),
      },
    },
  );
  const readings = useMeterReadingsControllerListTasks(
    DEFAULT_READING_TASK_QUERY,
    {
      query: {
        enabled: canViewBills,
        select: ({ data }) =>
          apartment
            ? data.total
            : new Set(data.items.map((task) => task.roomId)).size,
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
  const billsQuery = apartment ? summary : receivables;
  const outstanding =
    (apartment ? summary.data?.count : receivables.data?.leaseCount) ?? 0;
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
      count: workOrderCount,
      unit: '项',
      path: '/work-orders?scope=OPEN',
      query: workOrders,
    },
    {
      visible: canViewBills,
      title: '账单收款',
      icon: <PayCircleOutline />,
      hasPending: billsQuery.isSuccess && outstanding > 0,
      count: outstanding,
      unit: apartment ? '张' : '份租约',
      amount: billsQuery.data?.amount,
      path: apartment ? '/bills?view=COLLECTIBLE' : '/bills',
      query: billsQuery,
    },
    {
      visible: canViewExpenses,
      title: '应付支出',
      icon: <HandPayCircleOutline />,
      hasPending: unpaidExpenses.isSuccess && unpaidExpenseCount > 0,
      count: unpaidExpenseCount,
      unit: '笔',
      path: '/expenses?view=TODO',
      query: unpaidExpenses,
    },
    {
      visible: canViewBills,
      title: '水电抄表',
      icon: <BillOutline />,
      hasPending: readings.isSuccess && readingRoomCount > 0,
      count: readingRoomCount,
      unit: apartment ? '项' : '间房',
      path: '/meter-readings',
      query: readings,
    },
    {
      visible: canViewLeases,
      title: '退房结算',
      icon: <CheckCircleOutline />,
      hasPending: checkouts.isSuccess && pendingCheckoutCount > 0,
      count: pendingCheckoutCount,
      unit: '项',
      path: '/checkouts?view=CHECKOUT_PENDING',
      query: checkouts,
    },
    {
      visible: canViewBookings,
      title: '意向签约',
      icon: <CalendarOutline />,
      hasPending: bookings.isSuccess && openBookingCount > 0,
      count: openBookingCount,
      unit: '笔',
      path: '/bookings?status=OPEN',
      query: bookings,
    },
  ]
    .filter((row) => row.visible)
    .sort((a, b) => Number(b.hasPending) - Number(a.hasPending));

  if (!pendingRows.length) return null;
  const visibleRows =
    apartment && !expanded
      ? pendingRows.filter((row) => row.hasPending || !row.query.isSuccess)
      : pendingRows;
  const canExpand =
    apartment &&
    pendingRows.some((row) => row.query.isSuccess && !row.hasPending);
  return (
    <section
      className={'card-frame ' + styles.card}
      aria-labelledby="reminders-heading"
    >
      <div className={styles.heading}>
        <h2 id="reminders-heading">
          <ClockCircleOutline aria-hidden="true" />
          {apartment ? '待办事项' : '待办事务统计'}
        </h2>
        {canExpand && (
          <Button
            size="small"
            className="brand-foreground touch-action-button"
            color="primary"
            fill="none"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? '仅看待办' : '查看全部'}
          </Button>
        )}
      </div>
      {!visibleRows.length && (
        <p className="flex items-center gap-2 text-muted py-2">
          <CheckCircleOutline className="text-status-success" />
          暂无待办事项
        </p>
      )}
      <div className={styles.tasks}>
        {visibleRows.map(
          ({ title, count, unit, amount, path, query, icon, hasPending }) => (
            <BusinessLink
              key={path}
              to={path}
              data-active={hasPending || undefined}
            >
              <span className={styles.taskName}>
                <span aria-hidden="true">{icon}</span>
                {title}
                <RightOutline
                  aria-hidden="true"
                  className="ms-auto text-ui-meta text-muted"
                />
              </span>
              <span aria-live="polite" className={styles.taskCount}>
                {query.isPending && '统计加载中'}
                {query.isError && '统计暂不可用'}
                {query.isSuccess && (
                  <>
                    <strong>{count}</strong>
                    {unit}
                    {amount != null && <b>{formatMoney(amount)}</b>}
                  </>
                )}
              </span>
            </BusinessLink>
          ),
        )}
      </div>
    </section>
  );
}
