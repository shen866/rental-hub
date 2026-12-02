import { Card } from 'antd-mobile';
import {
  BillOutline,
  CalendarOutline,
  CheckCircleOutline,
  HandPayCircleOutline,
  PayCircleOutline,
  RightOutline,
} from 'antd-mobile-icons';
import { Link } from 'react-router-dom';
import {
  useBillsControllerOverdueSummary,
  useBookingsControllerList,
  useExpensesControllerList,
  useMeterReadingsControllerListTasks,
  useRemindersControllerList,
} from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import { formatMoney } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import { DEFAULT_READING_TASK_QUERY } from '../meter-readings/reading-task-query';
import styles from './DashboardReminders.module.css';
import cardStyles from '../../styles/card.module.css';

/** 按业务权限展示当前待办统计，每项打开同一筛选范围的列表。 */
export default function DashboardReminders() {
  const { user } = useAuth();
  const canViewBills = hasPermission(user, 'bill:view');
  const canViewLeases = hasPermission(user, 'lease:view');
  const canViewBookings = canViewLeases || hasPermission(user, 'lease:manage');

  const canPay =
    hasPermission(user, 'expense:view') &&
    hasPermission(user, 'disbursement:pay');

  const unpaidExpenses = useExpensesControllerList(
    { view: 'TODO', pageSize: 1 },
    { query: { enabled: canPay, select: ({ data }) => data.total } },
  );
  const overdue = useBillsControllerOverdueSummary({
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
      query: { enabled: canViewBookings, select: ({ data }) => data.total },
    },
  );

  const rows = [
    {
      visible: canViewBills,
      title: '账单催收',
      icon: <PayCircleOutline />,
      tone: styles.collection,
      count: overdue.data?.data.leaseCount ?? 0,
      detail: `${overdue.data?.data.leaseCount ?? 0} 份租约 · 待催收 ${formatMoney(overdue.data?.data.totalAmount)}`,
      path: '/bills?overdue=1&view=lease',
      query: overdue,
    },
    {
      visible: canPay,
      title: '账单支付',
      icon: <HandPayCircleOutline />,
      tone: styles.collection,
      count: unpaidExpenses.data ?? 0,
      detail: `${unpaidExpenses.data ?? 0} 笔待付款`,
      path: '/expenses?view=TODO',
      query: unpaidExpenses,
    },
    {
      visible: canViewBills,
      title: '水电抄表',
      icon: <BillOutline />,
      tone: styles.reading,
      count: readings.data ?? 0,
      detail: `${readings.data ?? 0} 间房待抄表`,
      path: '/meter-readings',
      query: readings,
    },
    {
      visible: canViewLeases,
      title: '退房结算',
      icon: <CheckCircleOutline />,
      tone: styles.checkout,
      count: checkouts.data ?? 0,
      detail: `${checkouts.data ?? 0} 项待结算`,
      path: '/reminders?type=CHECKOUT_PENDING',
      query: checkouts,
    },
    {
      visible: canViewBookings,
      title: '意向签约',
      icon: <CalendarOutline />,
      tone: styles.booking,
      count: bookings.data ?? 0,
      detail: `${bookings.data ?? 0} 笔已预订待签约`,
      path: '/leases?status=BOOKINGS',
      query: bookings,
    },
  ].filter((row) => row.visible);

  if (!rows.length) return null;
  return (
    <Card
      title={<h2>待办事务统计</h2>}
      className={styles.card}
      headerClassName={cardStyles.sectionHeading}
    >
      <div className={styles.rows}>
        {rows.map(({ title, detail, path, query, icon, tone, count }) => (
          <Link key={path} to={path} className={styles.row}>
            <span aria-hidden="true" className={`${styles.icon} ${tone}`}>
              {icon}
            </span>
            <strong className={styles.label}>{title}</strong>
            <span
              className={`${styles.detail} ${query.isSuccess && count > 0 ? styles.pending : ''}`}
            >
              {query.isLoading
                ? '加载中…'
                : query.isError
                  ? '统计暂不可用'
                  : detail}
            </span>
            <RightOutline aria-hidden="true" className={styles.arrow} />
          </Link>
        ))}
      </div>
    </Card>
  );
}
