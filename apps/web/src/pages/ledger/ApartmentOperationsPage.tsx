import { Card, NavBar } from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useLedgerControllerOverview } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import { currentMonth } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ApartmentLedgerRows from './ApartmentLedgerRows';
import cardStyles from '../../styles/card.module.css';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 独立展示所选经营月份的各公寓经营明细及对账入口。 */
export default function ApartmentOperationsPage() {
  const goBack = usePageBack();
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

  const pageHeader = (
    <header className={headerStyles.pageHeader}>
      <NavBar className={headerStyles.pageHeaderNav} onBack={() => goBack('/')}>
        <h1>各公寓经营明细</h1>
      </NavBar>
    </header>
  );
  const rows = overview.data?.data.rows ?? [];

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      <Card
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
        className={cardStyles.card}
        headerClassName={cardStyles.sectionHeading}
        title={<h2>统计月份</h2>}
      >
        <p className={layoutStyles.emptyHint}>
          {canViewLedger
            ? '按所选经营月份查看各公寓经营数据，点击公寓查看对账明细。'
            : '当前账号没有查看经营明细的权限。'}
        </p>
      </Card>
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
