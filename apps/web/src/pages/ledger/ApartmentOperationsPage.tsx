import { NavBar } from 'antd-mobile';
import { useSearchParams } from 'react-router-dom';
import { useLedgerControllerOverview } from '@rental-hub/api-client';
import { useAuth } from '../../auth/AuthContext';
import usePageBack from '../../hooks/usePageBack';
import AsyncContent from '../../components/AsyncContent';
import MonthField from '../../components/MonthField';
import styles from './ApartmentOperationsPage.module.css';
import { currentMonth, formatMoney } from '../../lib/format';
import { hasPermission } from '../../lib/permissions';
import ApartmentLedgerRows from './ApartmentLedgerRows';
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
      {canViewLedger ? (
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
                <div>
                  <dt>实际已收</dt>
                  <dd>{formatMoney(summary.received)}</dd>
                </div>
                <div>
                  <dt>实际已付</dt>
                  <dd>{formatMoney(summary.paid)}</dd>
                </div>
                <div>
                  <dt>剩余待收</dt>
                  <dd>{formatMoney(summary.remaining)}</dd>
                </div>
              </dl>
              <p>经营毛利按应收扣除核销损失与应付计算。</p>
            </>
          )}
        </section>
      ) : (
        <p className={layoutStyles.emptyHint}>
          当前账号没有查看经营明细的权限。
        </p>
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
