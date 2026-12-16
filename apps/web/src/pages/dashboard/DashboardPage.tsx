import usePageState from '../../hooks/usePageState';
import { Button } from 'antd-mobile';

import { BillOutline, FileOutline, UserOutline } from 'antd-mobile-icons';
import { BusinessLink, useBusinessNavigate } from '../../lib/businessRoutes';
import {
  useApartmentsControllerGetById,
  useLedgerControllerOverview,
  useSetupControllerGetStatus,
  usePaymentsControllerSummary,
} from '@rental-hub/api-client';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import DashboardEntries from './DashboardEntries';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { currentMonth } from '../../lib/format';
import { useAuth } from '../../auth/AuthContext';
import useApartmentSwitch from '../../auth/useApartmentSwitch';
import { hasPermission } from '../../lib/permissions';
import DashboardStatistics from './DashboardStatistics';
import DashboardRoomStatistics from './DashboardRoomStatistics';
import ApartmentSetup from './ApartmentSetup';
import DashboardActions from './DashboardActions';
import DashboardReminders from './DashboardReminders';
import DashboardBillingFailures from './DashboardBillingFailures';
import styles from './Dashboard.module.css';

/** 工作台：本月经营概览、待办和快捷入口。 */
export default function DashboardPage() {
  const navigate = useBusinessNavigate();
  const { user, apartment } = useAuth();
  const { hasPendingPayment } = useApartmentSwitch();

  const [month, setMonth] = usePageState('month', currentMonth);

  const canViewLedger = hasPermission(user, 'ledger:view');

  const canViewBills = hasPermission(user, 'bill:view');
  const organizationName =
    useSetupControllerGetStatus().data?.data.organizationName;
  const profile = useApartmentsControllerGetById(apartment?.apartmentId ?? '', {
    query: { enabled: !!apartment && hasPermission(user, 'apartment:view') },
  });
  const overview = useLedgerControllerOverview(
    { period: month },
    { query: { enabled: canViewLedger } },
  );

  const payments = usePaymentsControllerSummary(
    { period: month },
    { query: { enabled: canViewBills && !canViewLedger } },
  );

  const property = profile.data?.data || undefined;
  const statistics = canViewLedger ? overview : payments;
  const reports = [
    {
      title: '全部租约',
      path: '/leases',
      icon: FileOutline,
      visible:
        hasPermission(user, 'lease:view') ||
        hasPermission(user, 'lease:manage'),
    },
    {
      title: '全部账单',
      path: '/bills',
      icon: BillOutline,
      visible: canViewBills,
    },
  ].filter((item) => item.visible);

  const tasks = (
    <>
      <DashboardBillingFailures />
      <DashboardReminders />
    </>
  );

  return (
    <PrimaryPageLayout
      title={apartment?.name ?? '经营总览'}
      actions={
        !apartment && (
          <Button
            fill="none"
            size="large"
            className="min-w-0"
            aria-label="进入我的账号"
            onClick={() => void navigate('/more')}
          >
            <span
              className="inline-flex items-center gap-2 min-w-0 text-ink text-[22px] [&>span]:text-muted
              [&>span]:text-ui-meta [&>span]:[overflow-wrap:anywhere]"
            >
              <span>
                {[organizationName, user?.role?.name]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              <UserOutline aria-hidden="true" />
            </span>
          </Button>
        )
      }
    >
      {!apartment && reports.length > 0 && (
        <nav aria-label="跨公寓查询" className="flex gap-3">
          {reports.map(({ title, path, icon: Icon }) => (
            <BusinessLink
              key={path}
              className="card-frame bg-surface flex flex-1 items-center justify-center min-h-13 gap-2 text-brand-ink no-underline"
              to={path}
            >
              <Icon aria-hidden="true" className="text-xl" />
              {title}
            </BusinessLink>
          ))}
        </nav>
      )}
      {apartment && <DashboardEntries property={property} />}
      {hasPendingPayment && (
        <div role="alert" className="card-frame bg-surface p-4">
          <strong>上笔收付款结果待核对</strong>
          <p>请先核对本公寓流水，避免重复收付。</p>
          {canViewBills || hasPermission(user, 'expense:view') ? (
            <BusinessLink
              className="inline-flex min-h-11 items-center"
              to="/payments"
            >
              前往核对
            </BusinessLink>
          ) : (
            <p>请联系有流水权限的成员核对后再切换公寓。</p>
          )}
        </div>
      )}
      {apartment && !apartment.permissions.length && (
        <p>当前岗位没有业务权限，请联系公寓所有者。</p>
      )}
      {apartment && <DashboardActions />}
      {apartment && property?.status === 'PREPARING' && <ApartmentSetup />}
      {apartment && tasks}
      <div className={styles.statistics}>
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
        {!apartment && <DashboardRoomStatistics />}
      </div>
      {!apartment && tasks}
      {!apartment && <DashboardActions />}
    </PrimaryPageLayout>
  );
}
