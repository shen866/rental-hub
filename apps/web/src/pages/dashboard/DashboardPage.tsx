import usePageState from '../../hooks/usePageState';

import { BusinessLink } from '../../lib/businessRoutes';
import {
  useApartmentsControllerGetById,
  useLedgerControllerOverview,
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
import ApartmentSetup from './ApartmentSetup';
import DashboardActions from './DashboardActions';
import DashboardReminders from './DashboardReminders';
import DashboardBillingFailures from './DashboardBillingFailures';
import styles from './Dashboard.module.css';

/** 工作台：本月经营概览、待办和快捷入口。 */
export default function DashboardPage() {
  const { user, apartment } = useAuth();
  const { hasPendingPayment } = useApartmentSwitch();

  const [month, setMonth] = usePageState('month', currentMonth);

  const canViewLedger = hasPermission(user, 'ledger:view');

  const canViewBills = hasPermission(user, 'bill:view');
  const profile = useApartmentsControllerGetById(apartment?.apartmentId ?? '', {
    query: { enabled: hasPermission(user, 'apartment:view') },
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
  const tasks = (
    <>
      <DashboardBillingFailures />
      <DashboardReminders />
    </>
  );

  if (!apartment) return null;
  return (
    <PrimaryPageLayout title={apartment?.name ?? '经营总览'}>
      {<DashboardEntries property={property} />}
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
      {!apartment.permissions.length && (
        <p>当前岗位没有业务权限，请联系公寓所有者。</p>
      )}
      {<DashboardActions />}
      {property?.status === 'PREPARING' && <ApartmentSetup />}
      {tasks}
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
      </div>
    </PrimaryPageLayout>
  );
}
