import { Card } from 'antd-mobile';
import {
  AddOutline,
  BillOutline,
  FileOutline,
  PayCircleOutline,
  RightOutline,
  SetOutline,
} from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerOverview,
  usePaymentsControllerList,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import MonthField from '../components/MonthField';
import BusinessTodos from './BusinessTodos';
import ApartmentLedgerRows from './ApartmentLedgerRows';
import DashboardProgress from './DashboardProgress';
import DashboardReminders from './DashboardReminders';
import { currentMonth, formatMoney } from '../lib/format';
import { useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { hasPermission } from '../lib/permissions';

const shortcuts = [
  {
    title: '新签租约',
    path: '/leases/new',
    icon: <AddOutline />,
  },
  {
    title: '待收款',
    path: '/bills?status=UNPAID',
    icon: <PayCircleOutline />,
  },
  { title: '抄水电', path: '/meter-readings', icon: <BillOutline /> },
  { title: '登记工单', path: '/work-orders', icon: <SetOutline /> },
  {
    title: '退房结算',
    path: '/checkouts?status=INSPECTED',
    icon: <FileOutline />,
  },
];

/** 工作台：本月经营概览、待办和快捷入口。 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canViewLedger = hasPermission(user, 'ledger:view');
  const canViewBills = hasPermission(user, 'bill:view');
  const [month, setMonth] = useState(currentMonth);
  const overview = useLedgerControllerOverview(
    { period: month },
    { query: { enabled: canViewLedger } },
  );
  const pending = useBillsControllerPendingSummary({
    query: { enabled: canViewBills },
  });
  const overdue = useBillsControllerOverdueSummary({
    query: { enabled: canViewBills },
  });
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(year, monthNumber, 0).getDate();
  const payments = usePaymentsControllerList(
    {
      pageSize: 1000,
      paidFrom: `${month}-01`,
      paidTo: `${month}-${String(lastDay).padStart(2, '0')}`,
    },
    { query: { enabled: canViewBills } },
  );
  const data = overview.data?.data;
  const pendingData = pending.data?.data;
  const overdueData = overdue.data?.data;
  const monthCollected = (payments.data?.data.items ?? []).reduce(
    (sum, payment) =>
      payment.paidAt?.slice(0, 7) === month ? sum + (payment.amount ?? 0) : sum,
    0,
  );
  const visibleShortcuts = shortcuts.filter((item) => {
    if (item.title === '新签租约')
      return (
        hasPermission(user, 'room:view') && hasPermission(user, 'lease:manage')
      );
    if (item.title === '待收款')
      return (
        hasPermission(user, 'bill:view') && hasPermission(user, 'bill:manage')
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
    if (item.title === '退房结算')
      return (
        hasPermission(user, 'lease:manage') && hasPermission(user, 'lease:view')
      );
    return true;
  });
  const loading =
    (canViewLedger && overview.isLoading) ||
    (canViewBills &&
      (pending.isLoading || overdue.isLoading || payments.isLoading));
  const summaryError =
    (canViewLedger ? overview.error : null) ??
    (canViewBills ? (pending.error ?? overdue.error ?? payments.error) : null);
  const retrySummary = () => {
    if (canViewLedger) void overview.refetch();
    if (canViewBills) {
      void pending.refetch();
      void overdue.refetch();
      void payments.refetch();
    }
  };

  return (
    <div className="page dashboard-page">
      <section className="dashboard-welcome">
        <div>
          <span className="dashboard-eyebrow">运营概览</span>
          <h2>今天，先处理重要的事</h2>
          <p>把待办逐项完成，房屋经营状态一目了然。</p>
        </div>
        <MonthField value={month} onChange={setMonth} />
      </section>
      {canViewBills && (overdueData?.totalCount ?? 0) > 0 && (
        <button
          className="notice-card"
          onClick={() => void navigate('/bills?overdue=1')}
        >
          <BillOutline />
          <span>
            <strong>{overdueData?.totalCount} 笔账单已逾期</strong>
            <br />
            合计 {formatMoney(overdueData?.totalAmount)}，点击前往处理
          </span>
          <RightOutline />
        </button>
      )}
      <BusinessTodos />
      {visibleShortcuts.length > 0 && (
        <Card className="section-card dashboard-actions">
          <div className="section-heading">
            <div>
              <span className="dashboard-eyebrow">高频事务</span>
              <h2>现在开始</h2>
            </div>
          </div>
          <div className="quick-grid">
            {visibleShortcuts.map((item) => (
              <button
                className="quick-entry"
                key={item.title}
                onClick={() => void navigate(item.path)}
              >
                <span className="quick-icon">{item.icon}</span>
                <span>{item.title}</span>
              </button>
            ))}
          </div>
        </Card>
      )}
      <DashboardReminders />
      <AsyncContent
        loading={loading}
        error={summaryError}
        onRetry={retrySummary}
      >
        <section className="summary-hero dashboard-finance">
          <div className="dashboard-finance-heading">
            <div>
              <div className="summary-hero-label">{month} · 经营毛利</div>
              <div className="summary-hero-value">
                {canViewLedger ? formatMoney(data?.grossProfit) : '—'}
              </div>
            </div>
            <span className="finance-period">本月</span>
          </div>
          <div className="summary-hero-grid dashboard-finance-primary">
            <div className="metric">
              <span className="metric-label">本月应收</span>
              <strong className="metric-value">
                {canViewLedger ? formatMoney(data?.receivable) : '—'}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">本月已收</span>
              <strong className="metric-value">
                {canViewBills ? formatMoney(monthCollected) : '—'}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">本月待收</span>
              <strong className="metric-value">
                {canViewBills ? formatMoney(pendingData?.pendingAmount) : '—'}
              </strong>
            </div>
          </div>
          <details className="dashboard-more-metrics">
            <summary>查看完整经营数据</summary>
            <div className="summary-hero-grid">
              <div className="metric">
                <span className="metric-label">本月应付</span>
                <strong className="metric-value">
                  {canViewLedger ? formatMoney(data?.payable) : '—'}
                </strong>
              </div>
              <div className="metric">
                <span className="metric-label">出租房间</span>
                <strong className="metric-value">
                  {canViewLedger
                    ? `${data?.occupiedRoomCount ?? 0}/${data?.totalRoomCount ?? 0}`
                    : '—'}
                </strong>
              </div>
              <div className="metric">
                <span className="metric-label">空置成本</span>
                <strong className="metric-value">
                  {canViewLedger ? formatMoney(data?.vacancyCost) : '—'}
                </strong>
              </div>
              <div className="metric">
                <span className="metric-label">水电差价</span>
                <strong className="metric-value">
                  {canViewLedger ? formatMoney(data?.utilityDiff) : '—'}
                </strong>
              </div>
            </div>
          </details>
        </section>
      </AsyncContent>
      {canViewLedger && (
        <DashboardProgress overview={data} monthCollected={monthCollected} />
      )}
      {canViewLedger && data?.rows && data.rows.length > 0 && (
        <ApartmentLedgerRows rows={data.rows} period={month} />
      )}
    </div>
  );
}
