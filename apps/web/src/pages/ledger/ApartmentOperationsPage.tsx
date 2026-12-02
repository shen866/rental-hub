import { Card, NavBar } from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useLedgerControllerOverview } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import useDesktopLayout from '../../hooks/useDesktopLayout';
import styles from './ApartmentOperationsPage.module.css';
import { currentMonth, formatMoney } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ApartmentLedgerRows from './ApartmentLedgerRows';
import cardStyles from '../../styles/card.module.css';
import headerStyles from '../../styles/page-header.module.css';
import layoutStyles from '../../styles/layout.module.css';

/** 独立展示所选经营月份的各公寓经营明细及对账入口。 */
export default function ApartmentOperationsPage() {
  const desktop = useDesktopLayout();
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
  const summary = overview.data?.data;
  const rows = summary?.rows ?? [];
  const monthField = canViewLedger && (
    <MonthField
      value={period}
      onChange={(month) =>
        setSearchParams({ period: month }, { replace: true })
      }
    />
  );

  return (
    <div className={layoutStyles.page}>
      {pageHeader}
      {!desktop && canViewLedger ? (
        <section className={styles.summary}>
          <div className={styles.month}>
            <h2>月度经营</h2>
            <div className={styles.monthPicker}>{monthField}</div>
          </div>
          {summary && (
            <>
              <p>经营毛利</p>
              <strong className={styles.profit}>
                {formatMoney(summary.grossProfit)}
              </strong>
              <dl>
                <div>
                  <dt>应收</dt>
                  <dd>{formatMoney(summary.receivable)}</dd>
                </div>
                <div>
                  <dt>应付</dt>
                  <dd>{formatMoney(summary.payable)}</dd>
                </div>
              </dl>
            </>
          )}
        </section>
      ) : (
        <Card
          extra={monthField}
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
      )}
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
