import { useSearchParams } from 'react-router-dom';
import { useLedgerControllerOverview } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import PageHeader from '../../components/PageHeader';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import Section from '../../components/Section';
import { currentMonth } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ApartmentLedgerRows from './ApartmentLedgerRows';
import layoutStyles from '../../styles/layout.module.css';

/** 独立展示所选经营月份的各公寓经营明细及对账入口。 */
export default function ApartmentOperationsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const canViewLedger = hasPermission(user, 'ledger:view');
  const requestedPeriod = searchParams.get('period') ?? '';
  const period = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedPeriod)
    ? requestedPeriod
    : currentMonth();

  const overview = useLedgerControllerOverview(
    { period },
    { query: { enabled: canViewLedger } },
  );

  const pageHeader = <PageHeader title={'各公寓经营明细'} back={'/'} />;
  const rows = overview.data?.data.rows ?? [];

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <Section
        title="统计月份"
        extra={
          canViewLedger && (
            <MonthField
              value={period}
              onChange={(month) =>
                setSearchParams({ period: month }, { replace: true })
              }
            />
          )
        }
      >
        <p className={layoutStyles.emptyHint}>
          {canViewLedger
            ? '按所选经营月份查看各公寓经营数据，点击公寓查看对账明细。'
            : '当前账号没有查看经营明细的权限。'}
        </p>
      </Section>
      {canViewLedger && (
        <AsyncContent
          loading={overview.isLoading}
          error={overview.error}
          empty={rows.length === 0}
          onRetry={() => void overview.refetch()}
        >
          <ApartmentLedgerRows key={period} rows={rows} period={period} />
        </AsyncContent>
      )}
    </div>
  );
}
