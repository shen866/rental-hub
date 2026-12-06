import { Button } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  useLedgerControllerOverview,
  useSetupControllerGetStatus,
  usePaymentsControllerSummary,
} from '@rental-hub/api-client';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import { moduleLabels } from '../../lib/navigation';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { currentMonth } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import DashboardStatistics from './DashboardStatistics';
import DashboardRoomStatistics from './DashboardRoomStatistics';
import DashboardActions from './DashboardActions';
import DashboardReminders from './DashboardReminders';
import DashboardBillingFailures from './DashboardBillingFailures';
import styles from './Dashboard.module.css';

/** 工作台：本月经营概览、待办和快捷入口。 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [month, setMonth] = useState(currentMonth);

  const canViewLedger = hasPermission(user, 'ledger:view');

  const canViewBills = hasPermission(user, 'bill:view');
  const organization =
    useSetupControllerGetStatus().data?.data.organizationName;
  const overview = useLedgerControllerOverview(
    { period: month },
    { query: { enabled: canViewLedger } },
  );

  const payments = usePaymentsControllerSummary(
    { period: month },
    { query: { enabled: canViewBills && !canViewLedger } },
  );

  const statistics = canViewLedger ? overview : payments;

  return (
    <PrimaryPageLayout
      title={moduleLabels.dashboard}
      actions={
        <Button
          fill="none"
          size="small"
          className="min-w-0 min-h-11"
          aria-label="进入我的账号"
          onClick={() => void navigate('/more')}
        >
          <span
            className="inline-flex items-center gap-2 min-w-0 text-ink text-[22px] [&>span]:text-muted
              [&>span]:text-ui-meta [&>span]:[overflow-wrap:anywhere]"
          >
            <span>
              {[organization, user?.role?.name].filter(Boolean).join(' · ')}
            </span>
            <UserOutline aria-hidden="true" />
          </span>
        </Button>
      }
    >
      <div className={`${styles.page} ${styles.columns}`}>
        <div className={styles.column}>
          {(canViewBills || canViewLedger) && (
            <AsyncContent
              loading={statistics.isLoading}
              error={statistics.error}
              onRetry={() => void statistics.refetch()}
            >
              <DashboardStatistics
                month={month}
                onMonthChange={setMonth}
                data={overview.data?.data}
                monthCollected={payments.data?.data.amount}
                canViewLedger={canViewLedger}
              />
            </AsyncContent>
          )}
          <DashboardRoomStatistics />
        </div>
        <div className={styles.column}>
          <DashboardActions />
          <DashboardReminders />
          <DashboardBillingFailures />
        </div>
      </div>
    </PrimaryPageLayout>
  );
}
