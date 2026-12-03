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
  useBillsControllerPendingSummary,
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
import cardStyles from '../../styles/card.module.css';
import styles from './DashboardReminders.module.css';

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
  const dueToday = useBillsControllerPendingSummary({
    query: { enabled: canViewBills },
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

  const pendingRows = [
    {
      visible: canViewWorkOrders,
      title: '工单处理',
      icon: <SetOutline />,
      count: workOrders.data ?? 0,
      detail: `${workOrders.data ?? 0} 项未完成`,
      path: '/work-orders?scope=OPEN',
      query: workOrders,
    },
    {
      visible: canViewBills,
      title: '账单收款',
      icon: <PayCircleOutline />,
      count: receivables.data?.leaseCount ?? 0,
      detail: `待收 ${formatMoney(receivables.data?.amount)}`,
      description: `${receivables.data?.leaseCount ?? 0} 份租约未结清`,
      path: '/bills',
      query: receivables,
    },
    {
      visible: canViewBills,
      title: '今日到期',
      icon: <CalendarOutline />,
      count: dueToday.data?.data.dueTodayCount ?? 0,
      detail: `${dueToday.data?.data.dueTodayCount ?? 0} 张 · 待收 ${formatMoney(dueToday.data?.data.dueTodayAmount)}`,
      path: '/bills?due=today',
      query: dueToday,
    },
    {
      visible: canViewExpenses,
      title: '应付支出',
      icon: <HandPayCircleOutline />,
      count: unpaidExpenses.data ?? 0,
      detail: `${unpaidExpenses.data ?? 0} 笔待付款`,
      path: '/expenses?view=TODO',
      query: unpaidExpenses,
    },
    {
      visible: canViewBills,
      title: '水电抄表',
      icon: <BillOutline />,
      count: readings.data ?? 0,
      detail: `${readings.data ?? 0} 间房待抄表`,
      path: '/meter-readings',
      query: readings,
    },
    {
      visible: canViewLeases,
      title: '退房结算',
      icon: <CheckCircleOutline />,
      count: checkouts.data ?? 0,
      detail: `${checkouts.data ?? 0} 项待结算`,
      path: '/checkouts?view=CHECKOUT_PENDING',
      query: checkouts,
    },
    {
      visible: canViewBookings,
      title: '意向签约',
      icon: <CalendarOutline />,
      count: bookings.data ?? 0,
      detail: `${bookings.data ?? 0} 笔已预订待签约`,
      path: '/bookings?status=OPEN',
      query: bookings,
    },
  ].filter((row) => row.visible && (row.count > 0 || row.query.isError));

  if (!pendingRows.length) return null;
  return (
    <section aria-labelledby="reminders-heading">
      <h2 id="reminders-heading" className={cardStyles.sectionHeading}>
        待办事务统计
      </h2>
      <Card className={styles.card}>
        {pendingRows.map(
          ({ title, detail, description, path, query, icon }) => (
            <Link key={path} to={path} className={styles.row}>
              <span aria-hidden="true" className={styles.icon}>
                {icon}
              </span>
              <span className={styles.content}>
                <span className={styles.identity}>
                  <strong>{title}</strong>
                  {description && !query.isError && (
                    <small>{description}</small>
                  )}
                </span>
                <span className={styles.value}>
                  {query.isError ? '统计暂不可用' : detail}
                </span>
                <RightOutline aria-hidden="true" className={styles.arrow} />
              </span>
            </Link>
          ),
        )}
      </Card>
    </section>
  );
}
