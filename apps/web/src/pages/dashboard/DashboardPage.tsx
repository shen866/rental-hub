import { Skeleton } from 'antd-mobile';
import { useContext } from 'react';
import { LocationOutline } from 'antd-mobile-icons';
import { PageIdentity } from '../../components/PageIdentity';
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
  const identity = useContext(PageIdentity);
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
  const showStatistics = canViewLedger || canViewBills;
  const tasks = (
    <>
      <DashboardBillingFailures />
      <DashboardReminders />
    </>
  );

  if (!apartment) return null;
  return (
    <PrimaryPageLayout title={apartment.name}>
      <div className="grid gap-(--section-gap) lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        {showStatistics && statistics.isLoading ? (
          <div
            role="status"
            aria-label="正在加载公寓信息"
            aria-busy="true"
            className={canViewLedger ? 'h-45 md:h-47' : 'h-35 md:h-38'}
          >
            <Skeleton
              animated
              className="motion-reduce:animate-none"
              style={{
                '--height': '100%',
                '--border-radius': 'var(--radius-summary)',
              }}
            />
          </div>
        ) : (
          <section className={styles.overview} aria-label="公寓信息">
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="flex flex-1 items-center gap-1 min-h-11 min-w-0 bg-transparent text-inherit border-0 p-0 text-left text-ui-secondary"
                onClick={identity?.inspect}
                aria-label={`${apartment.name} · ${apartment.address}，核对当前公寓`}
              >
                <LocationOutline
                  className="shrink-0 text-lg"
                  aria-hidden="true"
                />
                <span className="line-clamp-2 break-all">
                  {apartment.address || '公寓信息'}
                </span>
              </button>
              <span className="rounded-md px-2 py-1 max-w-[32%] break-all text-ui-meta bg-white/15">
                {apartment.role}
              </span>
            </div>
            {showStatistics && (
              <AsyncContent
                className="rounded-ui-card bg-surface text-ink"
                loading={false}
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
          </section>
        )}
        <DashboardEntries property={property} />
      </div>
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
      {property?.status === 'PREPARING' && <ApartmentSetup />}
      {tasks}
      <DashboardActions />
    </PrimaryPageLayout>
  );
}
