import { Button } from 'antd-mobile';
import { BillOutline, RightOutline, UserOutline } from 'antd-mobile-icons';
import { Link, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerOverview,
  usePaymentsControllerSummary,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent';
import { currentMonth, formatMoney } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import DashboardStatistics from './DashboardStatistics';
import DashboardActions from './DashboardActions';
import DashboardReminders from './DashboardReminders';
import DashboardBillingFailures from './DashboardBillingFailures';
import dashboardPageStyles from './DashboardPage.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 工作台：本月经营概览、待办和快捷入口。 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [month, setMonth] = useState(currentMonth);

  const canViewLedger = hasPermission(user, 'ledger:view');

  const overview = useLedgerControllerOverview(
    { period: month },
    { query: { enabled: canViewLedger } },
  );

  const canViewBills = hasPermission(user, 'bill:view');

  const pending = useBillsControllerPendingSummary({
    query: { enabled: canViewBills },
  });
  const overdue = useBillsControllerOverdueSummary({
    query: { enabled: canViewBills },
  });
  const payments = usePaymentsControllerSummary(
    { period: month },
    { query: { enabled: canViewBills } },
  );

  const data = overview.data?.data;
  const pendingData = pending.data?.data;
  const overdueData = overdue.data?.data;
  const monthCollected = data?.received ?? payments.data?.data.amount ?? 0;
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
    <div
      className={`${layoutStyles.page} ${dashboardPageStyles.dashboardPage}`}
    >
      <header className={dashboardPageStyles.masthead}>
        <div>
          <span className={dashboardPageStyles.brand}>Rental Hub</span>
          <h1>运营工作台</h1>
        </div>
        <Link
          className={dashboardPageStyles.accountLink}
          aria-label="进入我的账号"
          to="/more"
        >
          <UserOutline aria-hidden="true" />
        </Link>
      </header>
      <div className={dashboardPageStyles.activity}>
        <DashboardActions pendingCount={pendingData?.pendingCount} />
        <DashboardBillingFailures />
        {canViewBills && (overdueData?.totalCount ?? 0) > 0 && (
          <Button
            size="small"
            onClick={() => void navigate('/bills?overdue=1')}
          >
            <BillOutline />
            <span>
              <strong>{overdueData?.totalCount} 笔账单已逾期</strong>
              <br />
              合计 {formatMoney(overdueData?.totalAmount)}，点击前往处理
            </span>
            <RightOutline />
          </Button>
        )}
        <DashboardReminders />
      </div>
      {(canViewBills || canViewLedger) && (
        <AsyncContent
          loading={loading}
          error={summaryError}
          onRetry={retrySummary}
        >
          <DashboardStatistics
            month={month}
            onMonthChange={setMonth}
            data={data}
            monthCollected={monthCollected}
            pendingAmount={pendingData?.pendingAmount}
            canViewLedger={canViewLedger}
            canViewBills={canViewBills}
          />
        </AsyncContent>
      )}
    </div>
  );
}
