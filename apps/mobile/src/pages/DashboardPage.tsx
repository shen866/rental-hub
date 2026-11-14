import { Card } from 'antd-mobile';
import {
  AddOutline,
  BillOutline,
  FileOutline,
  PayCircleOutline,
  RightOutline,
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
    title: '空房签约',
    path: '/apartments?status=DELIVERED',
    icon: <AddOutline />,
  },
  {
    title: '账单收款',
    path: '/bills?status=UNPAID',
    icon: <PayCircleOutline />,
  },
  { title: '待抄水电', path: '/bills?status=PENDING', icon: <BillOutline /> },
  { title: '合同办理', path: '/leases?status=ACTIVE', icon: <FileOutline /> },
  { title: '退房结算', path: '/checkouts', icon: <FileOutline /> },
  { title: '拿房合同', path: '/master-leases', icon: <FileOutline /> },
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
    if (item.title === '空房签约')
      return (
        hasPermission(user, 'apartment:view') &&
        hasPermission(user, 'room:view') &&
        hasPermission(user, 'lease:manage')
      );
    if (item.title === '账单收款' || item.title === '待抄水电')
      return (
        hasPermission(user, 'bill:view') && hasPermission(user, 'bill:manage')
      );
    if (item.title === '合同办理')
      return (
        hasPermission(user, 'lease:view') && hasPermission(user, 'lease:manage')
      );
    if (item.title === '拿房合同')
      return (
        hasPermission(user, 'master_lease:view') ||
        (hasPermission(user, 'master_lease:manage') &&
          hasPermission(user, 'apartment:view') &&
          hasPermission(user, 'landlord:view'))
      );
    if (item.title === '退房结算')
      return (
        hasPermission(user, 'lease:view') ||
        hasPermission(user, 'master_lease:view')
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
    <div className="page">
      <div className="page-title">
        <MonthField value={month} onChange={setMonth} />
      </div>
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
      <AsyncContent
        loading={loading}
        error={summaryError}
        onRetry={retrySummary}
      >
        <section className="summary-hero">
          <div className="summary-hero-label">
            {canViewLedger ? `${month} 经营毛利` : '经营数据'}
          </div>
          <div className="summary-hero-value">
            {canViewLedger ? formatMoney(data?.grossProfit) : '—'}
          </div>
          <div className="summary-hero-grid">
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
        </section>
      </AsyncContent>
      <BusinessTodos />
      {canViewLedger && (
        <DashboardProgress overview={data} monthCollected={monthCollected} />
      )}
      <DashboardReminders />
      {canViewLedger && data?.rows && data.rows.length > 0 && (
        <ApartmentLedgerRows rows={data.rows} period={month} />
      )}
      {visibleShortcuts.length > 0 && (
        <Card className="section-card">
          <div className="section-heading">
            <h2>快捷功能</h2>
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
    </div>
  );
}
