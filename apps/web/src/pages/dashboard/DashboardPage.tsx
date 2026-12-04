import { Button } from 'antd-mobile';
import { UserOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import {
  useLedgerControllerOverview,
  useSetupControllerGetStatus,
  usePaymentsControllerSummary,
} from '@rental-hub/api-client';
import ModuleHeader from '../../layout/ModuleHeader';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { currentMonth } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import DashboardStatistics from './DashboardStatistics';
import DashboardRoomStatistics from './DashboardRoomStatistics';
import DashboardActions from './DashboardActions';
import DashboardReminders from './DashboardReminders';
import DashboardBillingFailures from './DashboardBillingFailures';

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
    <div
      className="flex flex-col gap-(--section-gap) [--section-heading-margin-bottom:var(--space-8)]
      [--section-gap:var(--space-20)] [overflow-anchor:none]"
    >
      <ModuleHeader
        module="dashboard"
        right={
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
      />
      <div
        className="grid min-w-0 gap-[inherit]
        min-[1050px]:[&:has(.scope-dashboard-page-activity:not(:empty))]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]
        min-[1050px]:[&:has(.scope-dashboard-page-activity:not(:empty))]:[align-items:start]"
      >
        <div
          className="scope-dashboard-page-activity grid min-w-0 gap-[inherit] empty:hidden
          min-[1050px]:[&:has(+&:empty)]:col-span-full min-[1050px]:[&:empty+&]:col-span-full"
        >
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
        <div
          className="scope-dashboard-page-activity grid min-w-0 gap-[inherit] empty:hidden
          min-[1050px]:[&:has(+&:empty)]:col-span-full min-[1050px]:[&:empty+&]:col-span-full"
        >
          <DashboardActions />
          <DashboardReminders />
          <DashboardBillingFailures />
        </div>
      </div>
    </div>
  );
}
